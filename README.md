# @wrk-t/communication

Communication infrastructure for NestJS: SMTP email plus SMS providers.

## SMS providers

The SMS channel talks to one `SmsProvider`. Kavenegar and Faraz SMS are the built-in implementations.

### Faraz SMS

Official Faraz SMS REST API:

- Base URL: `https://api.farazsms.com`
- Docs: [https://docs.farazsms.com](https://docs.farazsms.com)
- Website: [https://farazsms.com](https://farazsms.com)
- Auth header: `Api-Key: <YOUR_API_KEY>` (case-sensitive)
- Also send `Content-Type: application/json` and `Accept: application/json`

Simple SMS uses `POST /ws/v1/sms/simple`. Pattern / OTP SMS uses `POST /ws/v1/sms/pattern`.

```ts
import {
	FarazSmsProvider,
	SmsChannel,
	createSmsProvider,
} from "@wrk-t/communication";

const faraz = new FarazSmsProvider({
	apiKey: process.env.FARAZSMS_API_KEY ?? "",
	lineNumber: process.env.FARAZSMS_LINE_NUMBER ?? "",
});

const sms = new SmsChannel(faraz);

await sms.send({
	channel: "sms",
	to: "09120000000",
	body: "Your order is ready",
});

await faraz.sendPattern({
	code: "otp-pattern",
	attributes: { var1: "12345" },
	recipient: "09120000000",
});

const fromFactory = createSmsProvider({
	provider: "farazsms",
	farazsms: {
		apiKey: process.env.FARAZSMS_API_KEY ?? "",
		lineNumber: process.env.FARAZSMS_LINE_NUMBER ?? "",
	},
});
```

Optional config: `baseUrl` (defaults to `https://api.farazsms.com`), `timeoutMs`, and `numberFormat` (`english` by default).

### Kavenegar

```ts
import { KavenegarSmsProvider, SmsChannel } from "@wrk-t/communication";

const sms = new SmsChannel(
	new KavenegarSmsProvider({
		apiKey: process.env.KAVENEGAR_API_KEY ?? "",
		sender: process.env.KAVENEGAR_SENDER ?? "",
	}),
);
```

## Scripts

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
```
