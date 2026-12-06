/** Optional loopback transport for local integration servers. No production credentials are accepted. */
export function localIntegrationEndpoint(
  value: string | undefined,
  testCredential: boolean,
) {
  if (!value) return null;
  const url = new URL(value);
  if (
    !testCredential ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Integration overrides require a loopback origin and development credentials.",
    );
  }
  return url;
}
