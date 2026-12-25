import type {
	SendErrorCode,
	SendResult,
	SmsProvider,
	SmsSendInput,
} from "../channels";

// ════════════════════════════════════════════════════════════════
// FARAZ SMS — the official Faraz SMS REST provider
//
// Plain `fetch`, no SDK: simple and pattern/OTP sends are JSON POSTs
// authenticated with the `Api-Key` header. Docs: https://docs.farazsms.com
// Website: https://farazsms.com
//
// Faraz SMS answers with `{ status, message, data }`. HTTP 2xx plus
// `status: "success"` is an accepted send; anything else is normalized
// into our stable error codes rather than being guessed into a bucket.
// ════════════════════════════════════════════════════════════════

export interface IFarazSmsConfig {
	apiKey: string;
	/** Platform sender line; a tenant may override it per message. */
	lineNumber: string;
	/** Defaults to https://api.farazsms.com */
	baseUrl?: string;
	/** Per-request timeout in ms (default 10s). */
	timeoutMs?: number;
	/** `english` (default) or `persian` digit format. */
	numberFormat?: "english" | "persian";
}

export interface IFarazSmsPatternInput {
	/** Pattern / OTP recipient (`09120000000`). */
	recipient: string;
	/** Approved pattern code from the Faraz SMS panel. */
	code: string;
	/** Pattern placeholder values, e.g. `{ var1: "12345" }`. */
	attributes: Record<string, string>;
	/** Tenant sender line; falls back to the provider's configured line. */
	lineNumber?: string;
}

const DEFAULT_BASE_URL = "https://api.farazsms.com";
const DEFAULT_TIMEOUT_MS = 10_000;
const TRAILING_SLASHES = /\/+$/;
const SIMPLE_PATH = "/ws/v1/sms/simple";
const PATTERN_PATH = "/ws/v1/sms/pattern";

/**
 * Faraz SMS HTTP / body status → our stable code.
 *
 * - 400/422: the request or the recipient is unusable
 * - 401/403: the account/key is not allowed to send
 * - 402: no credit
 * - 429: rate limiting
 */
const FARAZSMS_ERROR_CODES: Record<number, SendErrorCode> = {
	400: "invalid_recipient",
	401: "provider_error",
	402: "insufficient_credit",
	403: "provider_error",
	422: "invalid_recipient",
	429: "rate_limited",
};

export function normalizeFarazSmsErrorCode(status: number): SendErrorCode {
	return FARAZSMS_ERROR_CODES[status] ?? "provider_error";
}

interface FarazSmsResponse {
	status?: string;
	message?: string | string[] | Record<string, unknown> | null;
	messages?: string | string[] | Record<string, unknown> | null;
	data?:
		| number
		| string
		| {
				id?: number | string;
				reason?: string;
		  }
		| null;
}

export class FarazSmsProvider implements SmsProvider {
	readonly name = "farazsms";
	readonly configured = true;

	private readonly baseUrl: string;
	private readonly timeoutMs: number;
	private readonly numberFormat: "english" | "persian";

	constructor(private readonly config: IFarazSmsConfig) {
		this.baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(
			TRAILING_SLASHES,
			"",
		);
		this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
		this.numberFormat = config.numberFormat ?? "english";
	}

	async send(input: SmsSendInput): Promise<SendResult> {
		const lineNumber = input.sender?.trim() || this.config.lineNumber;
		return await this.post(SIMPLE_PATH, {
			text: input.body,
			recipients: [input.to],
			line_number: lineNumber,
			number_format: this.numberFormat,
		});
	}

	/** Pattern / OTP send (`POST /ws/v1/sms/pattern`). */
	async sendPattern(input: IFarazSmsPatternInput): Promise<SendResult> {
		const lineNumber = input.lineNumber?.trim() || this.config.lineNumber;
		return await this.post(PATTERN_PATH, {
			code: input.code,
			attributes: input.attributes,
			recipient: input.recipient,
			line_number: lineNumber,
			number_format: this.numberFormat,
		});
	}

	private async post(
		path: string,
		body: Record<string, unknown>,
	): Promise<SendResult> {
		const url = `${this.baseUrl}${path}`;

		let response: Response;
		try {
			response = await fetch(url, {
				method: "POST",
				headers: {
					"Api-Key": this.config.apiKey,
					"Content-Type": "application/json",
					Accept: "application/json",
				},
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(this.timeoutMs),
			});
		} catch (error) {
			return {
				provider: this.name,
				status: "failed",
				errorCode: "provider_error",
				errorMessage:
					error instanceof Error ? error.message : "SMS provider unreachable",
			};
		}

		const payload = await readJson(response);
		const bodyStatus = payload?.status;
		const reason =
			payload?.data &&
			typeof payload.data === "object" &&
			!Array.isArray(payload.data)
				? payload.data.reason
				: undefined;

		if (response.ok && (bodyStatus === undefined || bodyStatus === "success")) {
			return {
				provider: this.name,
				status: "sent",
				providerMessageId: readMessageId(payload),
			};
		}

		const errorCode = mapFailure(response.status, reason);
		return {
			provider: this.name,
			status: "failed",
			errorCode,
			errorMessage:
				readErrorMessage(payload) ||
				`SMS provider responded ${response.status}`,
		};
	}
}

function mapFailure(httpStatus: number, reason?: string): SendErrorCode {
	if (reason === "insufficient_balance" || reason === "insufficient-balance") {
		return "insufficient_credit";
	}
	if (reason === "rate_limited") return "rate_limited";
	return normalizeFarazSmsErrorCode(httpStatus);
}

function readMessageId(payload: FarazSmsResponse | null): string | null {
	const data = payload?.data;
	if (data === undefined || data === null) return null;
	if (typeof data === "number" || typeof data === "string") {
		const text = String(data).trim();
		return text === "" ? null : text;
	}
	if (data.id === undefined || data.id === null) return null;
	return String(data.id);
}

function readErrorMessage(payload: FarazSmsResponse | null): string | null {
	if (!payload) return null;
	return (
		stringifyMessage(payload.message) ?? stringifyMessage(payload.messages)
	);
}

function stringifyMessage(value: FarazSmsResponse["message"]): string | null {
	if (value === undefined || value === null) return null;
	if (typeof value === "string") {
		const text = value.trim();
		return text === "" ? null : text;
	}
	if (Array.isArray(value)) {
		const text = value.map(String).join("; ").trim();
		return text === "" ? null : text;
	}
	try {
		return JSON.stringify(value);
	} catch {
		return null;
	}
}

async function readJson(response: Response): Promise<FarazSmsResponse | null> {
	try {
		return (await response.json()) as FarazSmsResponse;
	} catch {
		return null;
	}
}
