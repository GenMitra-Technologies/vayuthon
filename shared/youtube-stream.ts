const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const playerHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com']);

export function youtubeVideoId(input: string): string | undefined {
  const value = input.trim();
  if (videoIdPattern.test(value)) return value;

  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    let id: string | null = null;
    if (url.hostname === 'youtu.be') {
      id = url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
    } else if (playerHosts.has(url.hostname)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else id = url.pathname.match(/^\/(?:embed|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
    }
    if (id && videoIdPattern.test(id)) return id;
  } catch {}
}

export function youtubeEmbedUrl(input: string) {
  const id = youtubeVideoId(input);
  return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=0&rel=0` : '';
}
