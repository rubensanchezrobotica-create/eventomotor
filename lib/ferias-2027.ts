export const FERIAS_2027_PATH = "/ferias-motor-espana-2027";

export function ferias2027Published(environment = process.env.VERCEL_ENV) {
  return environment === "production";
}
