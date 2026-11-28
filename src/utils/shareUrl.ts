export function getShareOrigin(): string {
  const { protocol, host, hostname, origin } = window.location;
  if (hostname.startsWith('ais-dev-') && hostname.endsWith('.run.app')) {
    return `${protocol}//${host.replace(/^ais-dev-/, 'ais-pre-')}`;
  }
  return origin;
}

export function buildShareUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${getShareOrigin()}${normalizedPath}`;
}
