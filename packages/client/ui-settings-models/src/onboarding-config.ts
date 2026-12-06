/** Public page-bootstrap options shared by the Host and Client halves. */

import z from '@code-aio/schemastery'

/** Onboarding options after schema defaults are applied. */
export interface Config {
  /** Offer the browser API-key step when no native shell owns credential onboarding. */
  credentialOnboarding: boolean
  /**
   * The provider row whose API key the first-run step offers when nothing can serve yet;
   * without one the step offers only the local model and setting up later.
   */
  onboardingRoute?: OnboardingRoute | undefined
}

/** Onboarding options as written in configuration, before schema defaults. */
export interface ConfigInput {
  credentialOnboarding?: boolean
  onboardingRoute?: Omit<OnboardingRoute, 'settingsPath'> & { settingsPath?: string[] } | undefined
}

/** Directory identity of the onboarding provider row. */
export interface OnboardingRoute {
  /** Provider route id. */
  provider: string
  /** Owning settings namespace (the adapter plugin entry id). */
  settingsNs: string
  /** Path of the route inside that namespace; empty for a whole-namespace provider. */
  settingsPath: string[]
}

/** Validate Host configuration and its public page-bootstrap payload. */
export const Config: z<ConfigInput, Config> = z.object({
  credentialOnboarding: z.boolean().default(true),
  onboardingRoute: z.union([z.object({
    provider: z.string().min(1).required(),
    settingsNs: z.string().min(1).required(),
    settingsPath: z.array(z.string()).default([]),
  }), z.const(undefined)]),
})

/** Page-global key carrying only the public onboarding options. */
export const ONBOARDING_CONFIG_GLOBAL = '__CODE_AIO_MODELS_ONBOARDING__'
