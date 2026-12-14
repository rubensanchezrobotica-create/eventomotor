export const RALLYES_2027_PATH = "/rallyes-espana-2027";

export function rallyes2027Published(environment = process.env.VERCEL_ENV) {
  return environment === "production";
}
