import { type Language, type Source, stripForSpeech, tokenOverlap } from "@/lib/mog";

const TECH_HINTS = [
  "yapay zeka",
  "yapay zekâ",
  "ai",
  "teknoloji",
  "teknoloj",
  "yazılım",
  "yazilim",
  "bilgisayar",
  "oyun",
  "donanım",
  "donanim",
  "yeni",
  "güncel",
  "guncel",
  "haber",
  "startup",
  "kod",
  "model",
  "gpu",
  "cpu",
  "yazılım",
  "internet",
  "siber",
  "quantum",
  "kuantum",
];

function cleanHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;|&lt;|&gt;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, ms = 20_000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    return await work(controller.signal);
  } finally {
    window.clearTimeout(timer);
  }
}

interface WikiPage {
  title: string;
  snippet: string;
}

async function searchWiki(query: string, language: Language): Promise<Source[]> {
  const lang = language === "tr-TR" ? "tr" : "en";
  const searchIn = async (wikiLang: string): Promise<WikiPage[]> => {
    const endpoint = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=4&srprop=snippet&format=json&origin=*&utf8=1`;
    try {
      const res = await withTimeout((signal) => fetch(endpoint, { signal }));
      if (!res.ok) return [];
      const data = (await res.json()) as { query?: { search?: WikiPage[] } };
      return data.query?.search ?? [];
    } catch {
      return [];
    }
  };

  let usedLang = lang;
  let pages = await searchIn(lang);
  if (!pages.length && lang !== "en") {
    usedLang = "en";
    pages = await searchIn("en");
  }
  if (!pages.length) return [];

  const summaries = await Promise.all(
    pages.slice(0, 3).map(async (page) => {
      const title = page.title;
      const url = `https://${usedLang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`;
      let snippet = cleanHtml(page.snippet);
      try {
        const res = await withTimeout(
          (signal) =>
            fetch(
              `https://${usedLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
              { signal }
            ),
          12_000
        );
        if (res.ok) {
          const data = (await res.json()) as { extract?: string };
          if (data.extract) snippet = data.extract;
        }
      } catch {
        /* search snippet remains the fallback */
      }
      return {
        title,
        url,
        snippet: snippet.slice(0, 900),
        provider: `Wikipedia · ${usedLang.toUpperCase()}`,
      } satisfies Source;
    })
  );
  return summaries;
}

interface HNHit {
  objectID: string;
  title: string;
  url?: string;
  story_text?: string;
  points?: number;
  created_at?: string;
}

async function searchTechNews(query: string): Promise<Source[]> {
  try {
    const endpoint = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
      query
    )}&tags=story&hitsPerPage=3`;
    const res = await withTimeout((signal) => fetch(endpoint, { signal }), 15_000);
    if (!res.ok) return [];
    const data = (await res.json()) as { hits?: HNHit[] };
    return (data.hits ?? [])
      .filter((hit) => hit.title)
      .slice(0, 3)
      .map((hit) => ({
        title: hit.title,
        url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
        snippet:
          cleanHtml(hit.story_text ?? "").slice(0, 500) ||
          `${hit.points ?? 0} puan · ${hit.created_at ? new Date(hit.created_at).toLocaleDateString("tr-TR") : "Hacker News"} · Hacker News topluluğunda paylaşılan güncel başlık.`,
        provider: "Hacker News",
      }));
  } catch {
    return [];
  }
}

export async function fetchSources(query: string, language: Language): Promise<Source[]> {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLocaleLowerCase("tr-TR");
  const wantsTech = TECH_HINTS.some((hint) => lower.includes(hint));
  const [wiki, news] = await Promise.all([
    searchWiki(q, language),
    wantsTech ? searchTechNews(q) : Promise.resolve([]),
  ]);
  const relevantNews = news.filter(
    (source) => tokenOverlap(q, `${source.title} ${source.snippet}`) >= 0.2
  );
  const seen = new Set<string>();
  return [...relevantNews, ...wiki].filter((source) => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
}

export function extractiveBriefing(query: string, sources: Source[], language: Language): string {
  if (!sources.length) {
    return language === "tr-TR"
      ? `**${query}** için açık kaynaklarda doğrudan bir sonuç bulamadım. Sorguyu daha belirgin yazabilir veya sağlayıcı bağlantısını Ayarlar'dan doğrulayabilirsin. Kaynak uydurmuyorum.`
      : `I couldn't find a direct open-source result for **${query}**. Try a more specific query or verify the provider connection in Settings. I don't invent sources.`;
  }
  const main = sources.slice(0, 2);
  const intro =
    language === "tr-TR"
      ? `Açık kaynaklarda bulduğum gerçek bilgilere göre:`
      : `Based on the real open-source information I found:`;
  const body = main
    .map((source, index) => `**[${index + 1}] ${source.title}** — ${stripForSpeech(source.snippet, language).slice(0, 420)}`)
    .join("\n\n");
  const footer =
    language === "tr-TR"
      ? "\n\n_Yapay zekâ sağlayıcısı bağlı olmadığı için bu yanıt kaynak pasajlarından doğrudan derlendi._"
      : "\n\n_No AI provider was used; this answer is compiled directly from source excerpts._";
  return `${intro}\n\n${body}${footer}`;
}
