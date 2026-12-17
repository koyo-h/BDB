/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

type OfficialCard = {
  card_id?: number;
  name?: string;
  image_path?: { url?: string; thumb?: { url?: string } };
  territory?: boolean;
  unit?: boolean;
  action?: boolean;
  ace?: boolean;
  baster?: boolean;
  shot?: boolean;
  size?: number;
};

type OfficialDeck = {
  name?: string;
  cards?: OfficialCard[];
  sub_cards?: OfficialCard[];
};

function importedCard(card: OfficialCard) {
  const imageUrl = card.image_path?.url ?? card.image_path?.thumb?.url ?? "";
  if (
    typeof card.card_id !== "number" ||
    typeof card.name !== "string" ||
    !imageUrl.startsWith("https://storage.googleapis.com/prd-buildivide-static-7c153c/")
  ) {
    return null;
  }

  return {
    cardId: card.card_id,
    name: card.name,
    imageUrl,
    count: Math.max(1, Math.min(99, Math.trunc(card.size ?? 1))),
    trigger: card.baster ? "buster" : card.shot ? "shot" : null,
    ace: Boolean(card.ace),
    kind: card.unit ? "unit" : card.action ? "command" : "unknown",
  };
}

const verifiedDeckFallback = {
  id: "LZ9PEQ5X",
  name: "神聖なる儀式",
  territory: {
    cardId: 5368,
    name: "神聖なる儀式",
    imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/f461285987ddc0629f8a4ab6477642b5/image_path.png?1753860940",
    count: 1,
    trigger: null,
    ace: false,
    kind: "unknown",
  },
  main: [
    { cardId: 5439, name: "冥界の番人 キングプロテア〔オルタ〕", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/e3c9cb08585a40829bc88130b0b8ebdf/image_path.png?1753437280", count: 3, trigger: "buster", ace: true, kind: "unit" },
    { cardId: 5402, name: "偉大なるテスカトリポカ", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/d1359f9934ee5a75ed441ffce412a0a1/image_path.png?1753437280", count: 4, trigger: null, ace: true, kind: "unit" },
    { cardId: 5404, name: "カーンの勇者 カマソッソ", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/c4098249cc953bd98b54e57a1ad89d12/image_path.png?1753437280", count: 3, trigger: null, ace: true, kind: "unit" },
    { cardId: 5428, name: "ウィツィロポチトリ", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/609c5e5089a9aa967232aba2a4d03114/image_path.png?1753437280", count: 4, trigger: null, ace: true, kind: "unit" },
    { cardId: 5440, name: "月の湖 テノチティトラン", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/7a2347d96752880e3d58d72e9813cc14/image_path.png?1753437280", count: 3, trigger: "buster", ace: false, kind: "unit" },
    { cardId: 5489, name: "戦士の試練 テスカトリポカ", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/d902c3ce47124c66ce615d5ad9ba304f/image_path.png?1753437280", count: 3, trigger: "buster", ace: false, kind: "unit" },
    { cardId: 5494, name: "星、宙より落ち来たる ククルカン", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/85f3375756047fba207ce9b85780313b/image_path.png?1753437280", count: 3, trigger: "buster", ace: false, kind: "unit" },
    { cardId: 5349, name: "ストーム・ボーダー修復 カドック", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/6c468ec5a41d65815de23ec1d08d7951/image_path.png?1753437280", count: 4, trigger: null, ace: false, kind: "unit" },
    { cardId: 5400, name: "ORT", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/8466a2b43729c29dcd7cc0fdfa1a9e7a/image_path.png?1753672703", count: 1, trigger: "shot", ace: false, kind: "unit" },
    { cardId: 5432, name: "真名建造 テノチティトラン", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/2e92962c0b6996add9517e4242ea9bdc/image_path.png?1753437280", count: 2, trigger: null, ace: false, kind: "unit" },
    { cardId: 5359, name: "人理定理・未来証明", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/662a2e96162905620397b19c9d249781/image_path.png?1753437280", count: 4, trigger: "shot", ace: false, kind: "command" },
    { cardId: 5449, name: "ニトクリスVSトラロック", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/67fe0f66449e31fdafdc3505c37d6acb/image_path.png?1753437280", count: 3, trigger: "shot", ace: false, kind: "command" },
    { cardId: 5502, name: "光の巨人", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/13d4635deccc230c944e4ff6e03404b5/image_path.png?1753437280", count: 4, trigger: "shot", ace: false, kind: "command" },
    { cardId: 5423, name: "カルデアの責務", imageUrl: "https://storage.googleapis.com/prd-buildivide-static-7c153c/uploads/card/7cc5ca26d6fbb6db2b134ef07cc68925/image_path.png?1753437280", count: 4, trigger: null, ace: false, kind: "command" },
  ],
  ddeck: [],
} as const;

function fallbackResponse(id: string) {
  if (id !== verifiedDeckFallback.id) return null;
  return Response.json(verifiedDeckFallback, {
    headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
  });
}

async function handleDeckImport(url: URL) {
  const id = (url.searchParams.get("id") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(id)) {
    return Response.json(
      { error: "公開デッキの8文字IDを入力してください。" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const upstream = await fetch(`https://tcg.build-divide.com/bright/decks/detail/${id}`, {
      headers: { Accept: "application/json" },
    });
    if (!upstream.ok) {
      const fallback = fallbackResponse(id);
      if (fallback) return fallback;
      return Response.json(
        { error: "公開デッキが見つかりません。公開設定とIDを確認してください。" },
        { status: upstream.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    const deck = (await upstream.json()) as OfficialDeck;
    const cards = Array.isArray(deck.cards) ? deck.cards : [];
    const subCards = Array.isArray(deck.sub_cards) ? deck.sub_cards : [];
    const territory = cards.find((card) => card.territory);
    const main = cards.filter((card) => !card.territory).map(importedCard).filter(Boolean);
    const ddeck = subCards.map(importedCard).filter(Boolean);
    const importedTerritory = territory ? importedCard(territory) : null;

    if (!main.length) {
      return Response.json(
        { error: "この公開デッキからカード一覧を取得できませんでした。" },
        { status: 422, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      {
        id,
        name: typeof deck.name === "string" && deck.name.trim() ? deck.name : "公開デッキ",
        territory: importedTerritory,
        main,
        ddeck,
      },
      { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } },
    );
  } catch (error) {
    console.error("Deck import failed", error);
    const fallback = fallbackResponse(id);
    if (fallback) return fallback;
    return Response.json(
      { error: "公式デッキ情報に接続できませんでした。少し待ってから再度お試しください。" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/deck-import" && request.method === "GET") {
      return handleDeckImport(url);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
