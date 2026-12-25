import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { FarazSmsProvider } from "../src/sms/farazsms.provider";

interface CapturedRequest {
	url: string;
	method: string;
	headers: Record<string, string>;
	body: unknown;
}

const originalFetch = globalThis.fetch;

function headerMap(headers: HeadersInit | undefined): Record<string, string> {
	const result: Record<string, string> = {};
	if (!headers) return result;
	if (headers instanceof Headers) {
		for (const [key, value] of headers.entries()) {
			result[key] = value;
		}
		return result;
	}
	if (Array.isArray(headers)) {
		for (const [key, value] of headers) {
			result[key] = value;
		}
		return result;
	}
	for (const [key, value] of Object.entries(headers)) {
		if (typeof value === "string") result[key] = value;
	}
	return result;
}

function mockFetch(
	responseBody: unknown,
	status = 200,
): { calls: CapturedRequest[] } {
	const calls: CapturedRequest[] = [];
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input.toString();
		const rawBody = typeof init?.body === "string" ? init.body : "";
		calls.push({
			url,
			method: init?.method ?? "GET",
			headers: headerMap(init?.headers),
			body: rawBody ? (JSON.parse(rawBody) as unknown) : null,
		});
		return Promise.resolve(
			new Response(JSON.stringify(responseBody), {
				status,
				headers: { "Content-Type": "application/json" },
			}),
		);
	}) as typeof fetch;
	return { calls };
}

afterEach(() => {
	globalThis.fetch = originalFetch;
});

describe("FarazSmsProvider", () => {
	const provider = () =>
		new FarazSmsProvider({
			apiKey: "test-api-key",
			lineNumber: "90008361",
		});

	it("posts simple SMS to /ws/v1/sms/simple with Api-Key and JSON payload", async () => {
		const { calls } = mockFetch({
			status: "success",
			message: "",
			data: { id: 6976329, type: "simple", status: "in-queue" },
		});

		const result = await provider().send({
			to: "09120000000",
			body: "hello from faraz",
		});

		assert.equal(calls.length, 1);
		const call = calls[0];
		assert.ok(call);
		assert.equal(call.url, "https://api.farazsms.com/ws/v1/sms/simple");
		assert.equal(call.method, "POST");
		assert.equal(call.headers["Api-Key"], "test-api-key");
		assert.equal(call.headers["Content-Type"], "application/json");
		assert.equal(call.headers.Accept, "application/json");
		assert.deepEqual(call.body, {
			text: "hello from faraz",
			recipients: ["09120000000"],
			line_number: "90008361",
			number_format: "english",
		});
		assert.equal(result.status, "sent");
		assert.equal(result.provider, "farazsms");
		assert.equal(result.providerMessageId, "6976329");
	});

	it("posts pattern/OTP SMS to /ws/v1/sms/pattern with Api-Key and JSON payload", async () => {
		const { calls } = mockFetch({
			status: "success",
			message: "",
			data: { id: 6976330, type: "pattern", status: "in-queue" },
		});

		const result = await provider().sendPattern({
			code: "otp-pattern",
			attributes: { var1: "val1" },
			recipient: "09120000000",
		});

		assert.equal(calls.length, 1);
		const call = calls[0];
		assert.ok(call);
		assert.equal(call.url, "https://api.farazsms.com/ws/v1/sms/pattern");
		assert.equal(call.method, "POST");
		assert.equal(call.headers["Api-Key"], "test-api-key");
		assert.equal(call.headers["Content-Type"], "application/json");
		assert.equal(call.headers.Accept, "application/json");
		assert.deepEqual(call.body, {
			code: "otp-pattern",
			attributes: { var1: "val1" },
			recipient: "09120000000",
			line_number: "90008361",
			number_format: "english",
		});
		assert.equal(result.status, "sent");
		assert.equal(result.providerMessageId, "6976330");
	});

	it("uses a per-message sender line when one is provided", async () => {
		const { calls } = mockFetch({
			status: "success",
			message: "",
			data: { id: 1 },
		});

		await provider().send({
			to: "09120000000",
			body: "override line",
			sender: "3000505",
		});

		assert.deepEqual(calls[0]?.body, {
			text: "override line",
			recipients: ["09120000000"],
			line_number: "3000505",
			number_format: "english",
		});
	});
});
