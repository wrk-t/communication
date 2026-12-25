import type { SmsProvider } from "../channels";
import { FakeSmsProvider } from "./fake.provider";
import { FarazSmsProvider, type IFarazSmsConfig } from "./farazsms.provider";
import {
	type IKavenegarConfig,
	KavenegarSmsProvider,
} from "./kavenegar.provider";
import { UnconfiguredSmsProvider } from "./unconfigured.provider";

// ════════════════════════════════════════════════════════════════
// SMS PROVIDER FACTORY
//
// Host apps bind one `SmsProvider`. This factory is the single place that
// turns credentials into an implementation, so adding a provider does not
// leak construction details into the channel.
// ════════════════════════════════════════════════════════════════

export type SmsProviderConfig =
	| { provider: "kavenegar"; kavenegar: IKavenegarConfig }
	| { provider: "farazsms"; farazsms: IFarazSmsConfig }
	| { provider: "fake" }
	| { provider: "none" };

export function createSmsProvider(config: SmsProviderConfig): SmsProvider {
	switch (config.provider) {
		case "kavenegar":
			return new KavenegarSmsProvider(config.kavenegar);
		case "farazsms":
			return new FarazSmsProvider(config.farazsms);
		case "fake":
			return new FakeSmsProvider();
		case "none":
			return new UnconfiguredSmsProvider();
		default:
			return new UnconfiguredSmsProvider();
	}
}
