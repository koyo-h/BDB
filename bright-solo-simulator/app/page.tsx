"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useRef, useState } from "react";

type Zone =
  | "deck"
  | "hand"
  | "life"
  | "energy"
  | "field"
  | "territory"
  | "drop"
  | "remove"
  | "ddeck";
type Trigger = "buster" | "shot" | null;
type CardKind = "unit" | "command" | "unknown";

type Card = {
  id: string;
  cardId?: number;
  name: string;
  imageUrl?: string;
  trigger: Trigger;
  ace: boolean;
  kind: CardKind;
  rested: boolean;
  damage: number;
  counters: number;
  token?: boolean;
};

type Zones = Record<Zone, Card[]>;

type GameState = {
  status: "setup" | "mulligan" | "playing" | "gameover";
  zones: Zones;
  playOrder: "first" | "second";
  territory: {
    name: string;
    imageUrl?: string;
    opened: boolean;
    rested: boolean;
  };
  mulliganUsed: boolean;
  log: string[];
  startedAt: number | null;
};

type ImportedCard = {
  cardId: number;
  name: string;
  imageUrl: string;
  count: number;
  trigger: Trigger;
  ace: boolean;
  kind: CardKind;
};

type ImportedDeck = {
  id: string;
  name: string;
  territory: ImportedCard | null;
  main: ImportedCard[];
  ddeck: ImportedCard[];
};

type CardCatalog = Record<
  string,
  Pick<ImportedCard, "cardId" | "imageUrl" | "trigger" | "ace" | "kind">
>;

const zoneNames: Record<Zone, string> = {
  deck: "山札",
  hand: "手札",
  life: "ライフ",
  energy: "エナジー",
  field: "フィールド",
  territory: "テリトリー",
  drop: "ドロップ",
  remove: "リムーブ",
  ddeck: "Dデッキ",
};

const demoDeck = `4 初動ユニット [U]
4 サポートユニット [U]
4 エースユニット [U][A]
4 中型ユニット [U]
4 大型ユニット [U]
4 展開コマンド [C]
4 除去ショット [C][S]
4 防御バスター [U][B]
4 逆転バスター [U][B]
4 切り札バスター [C][B]`;

const emptyZones = (): Zones => ({
  deck: [],
  hand: [],
  life: [],
  energy: [],
  field: [],
  territory: [],
  drop: [],
  remove: [],
  ddeck: [],
});

const initialGame = (): GameState => ({
  status: "setup",
  zones: emptyZones(),
  playOrder: "first",
  territory: { name: "テリトリー", opened: false, rested: false },
  mulliganUsed: false,
  log: [],
  startedAt: null,
});

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseDeck(input: string, catalog: CardCatalog = {}): Card[] {
  const cards: Card[] = [];
  input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .forEach((line) => {
      const countMatch = line.match(/^(\d{1,3})\s*(?:x|×)?\s+(.+)$/i);
      const count = countMatch ? Number(countMatch[1]) : 1;
      const body = countMatch ? countMatch[2] : line;
      const trigger: Trigger = /\[B\]/i.test(body)
        ? "buster"
        : /\[S\]/i.test(body)
          ? "shot"
          : null;
      const ace = /\[A\]/i.test(body);
      const kind: CardKind = /\[U\]/i.test(body)
        ? "unit"
        : /\[C\]/i.test(body)
          ? "command"
          : "unknown";
      const name = body.replace(/\[(?:B|S|A|U|C)\]/gi, "").trim();
      const imported = catalog[name];
      for (let i = 0; i < count; i += 1) {
        cards.push({
          id: uid(),
          cardId: imported?.cardId,
          name,
          imageUrl: imported?.imageUrl,
          trigger: imported?.trigger ?? trigger,
          ace: imported?.ace ?? ace,
          kind: imported?.kind ?? kind,
          rested: false,
          damage: 0,
          counters: 0,
        });
      }
    });
  return cards;
}

function deckLine(card: ImportedCard) {
  const tags = [
    card.kind === "unit" ? "[U]" : card.kind === "command" ? "[C]" : "",
    card.ace ? "[A]" : "",
    card.trigger === "buster" ? "[B]" : card.trigger === "shot" ? "[S]" : "",
  ].join("");
  return `${card.count} ${card.name}${tags ? ` ${tags}` : ""}`;
}

function normalizeDeckId(input: string) {
  const value = input.trim();
  if (/^[a-z0-9]{8}$/i.test(value)) return value.toUpperCase();
  try {
    const url = new URL(value);
    const hashid = url.searchParams.get("hashid") ?? "";
    if (/^[a-z0-9]{8}$/i.test(hashid)) return hashid.toUpperCase();
  } catch {
    // The value can also be a bare public deck ID.
  }
  return null;
}

function cloneGame(game: GameState): GameState {
  return structuredClone(game);
}

function findCard(game: GameState, id: string): { card: Card; zone: Zone } | null {
  for (const zone of Object.keys(game.zones) as Zone[]) {
    const card = game.zones[zone].find((item) => item.id === id);
    if (card) return { card, zone };
  }
  return null;
}

function removeCard(game: GameState, id: string): Card | null {
  for (const zone of Object.keys(game.zones) as Zone[]) {
    const index = game.zones[zone].findIndex((card) => card.id === id);
    if (index >= 0) return game.zones[zone].splice(index, 1)[0];
  }
  return null;
}

function cardBadge(card: Card) {
  if (card.trigger === "buster") return "BUSTER";
  if (card.trigger === "shot") return "SHOT";
  if (card.ace) return "ACE";
  return card.kind === "unit" ? "UNIT" : card.kind === "command" ? "COMMAND" : "CARD";
}

function groupCardsByName(cards: Card[]): Card[][] {
  const groups = new Map<string, Card[]>();
  [...cards].reverse().forEach((card) => {
    const existing = groups.get(card.name);
    if (existing) existing.push(card);
    else groups.set(card.name, [card]);
  });
  return [...groups.values()];
}

type PreviewCard = {
  name: string;
  imageUrl?: string;
  badge: string;
  trigger: Trigger;
};

function CardTile({
  card,
  zone,
  selected,
  onSelect,
  onQuickToggle,
  onHover,
  onLeave,
}: {
  card: Card;
  zone: Zone;
  selected: boolean;
  onSelect: () => void;
  onQuickToggle?: () => void;
  onHover?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onLeave?: () => void;
}) {
  return (
    <button
      className={`card-tile ${card.imageUrl ? "has-image" : ""} ${selected ? "is-selected" : ""} ${card.rested ? "is-rested" : ""}`}
      onClick={onSelect}
      onDoubleClick={onQuickToggle}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onContextMenu={(event) => {
        if ((zone !== "energy" && zone !== "field") || !onQuickToggle) return;
        event.preventDefault();
        onQuickToggle();
      }}
      draggable
      onDragStart={(event) => {
        onLeave?.();
        event.dataTransfer.setData("text/card-id", card.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      aria-pressed={selected}
      aria-label={`${card.name}、${zoneNames[zone]}、${card.rested ? "レスト" : "スタンド"}`}
      title={zone === "energy" || zone === "field" ? "右クリック／ダブルクリックでレスト切替" : undefined}
    >
      {card.imageUrl && (
        <img
          className="card-art"
          src={card.imageUrl}
          alt=""
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
      <span className={`card-badge ${card.trigger ?? ""}`}>{cardBadge(card)}</span>
      <span className="card-name">{card.name}</span>
      <span className="card-meta">
        {card.ace && card.trigger ? "ACE · " : ""}
        {card.rested ? "REST" : "STAND"}
      </span>
      {(card.damage > 0 || card.counters !== 0) && (
        <span className="card-values">
          {card.damage > 0 && <span className="damage-pill">D {card.damage}</span>}
          {card.counters !== 0 && <span className="counter-pill">C {card.counters}</span>}
        </span>
      )}
    </button>
  );
}

function DropSurface({
  className = "",
  label,
  onDropCard,
  children,
}: {
  className?: string;
  label: string;
  onDropCard: (id: string) => void;
  children: React.ReactNode;
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  return (
    <section
      className={`drop-surface ${isDragOver ? "is-drag-over" : ""} ${className}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragOver(false);
        const id = event.dataTransfer.getData("text/card-id");
        if (id) onDropCard(id);
      }}
      aria-label={label}
    >
      {children}
    </section>
  );
}

export default function Home() {
  const [game, setGame] = useState<GameState>(initialGame);
  const [history, setHistory] = useState<GameState[]>([]);
  const [deckInput, setDeckInput] = useState(demoDeck);
  const [dDeckInput, setDDeckInput] = useState("");
  const [territoryInput, setTerritoryInput] = useState("テリトリー");
  const [deckCode, setDeckCode] = useState("LZ9PEQ5X");
  const [importedDeck, setImportedDeck] = useState<ImportedDeck | null>(null);
  const [importState, setImportState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [importMessage, setImportMessage] = useState("");
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [specialConstruction, setSpecialConstruction] = useState(false);
  const [showDeckEditor, setShowDeckEditor] = useState(false);
  const [inspector, setInspector] = useState<Zone | null>(null);
  const [inspectSearch, setInspectSearch] = useState("");
  const [scoutState, setScoutState] = useState<{ top: Card[]; bottom: Card[] } | null>(null);
  const [scoutDrag, setScoutDrag] = useState<{ zone: "top" | "bottom"; index: number } | null>(null);
  const [damageResult, setDamageResult] = useState<{ cards: Card[]; defeated: boolean } | null>(null);
  const [isLifeDragOver, setIsLifeDragOver] = useState(false);
  const [deckDragPos, setDeckDragPos] = useState<"top" | "bottom" | null>(null);
  const [hoveredCard, setHoveredCard] = useState<{ card: PreviewCard; side: "left" | "right" } | null>(null);
  const [hydrated, setHydrated] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const freshStart = new URLSearchParams(window.location.search).get("fresh") === "1";
      setEphemeralMode(freshStart);
      if (freshStart) {
        setHydrated(true);
        return;
      }
      const saved = localStorage.getItem("bright-solo-state-v1");
      const savedInputs = localStorage.getItem("bright-solo-inputs-v1");
      if (saved) {
        const parsed = JSON.parse(saved) as GameState;
        setGame({
          ...initialGame(),
          ...parsed,
          zones: { ...emptyZones(), ...parsed.zones },
        });
      }
      if (savedInputs) {
        const parsed = JSON.parse(savedInputs) as {
          deckInput?: string;
          dDeckInput?: string;
          territoryInput?: string;
          deckCode?: string;
          importedDeck?: ImportedDeck | null;
        };
        if (parsed.deckInput) setDeckInput(parsed.deckInput);
        if (parsed.dDeckInput !== undefined) setDDeckInput(parsed.dDeckInput);
        if (parsed.territoryInput) setTerritoryInput(parsed.territoryInput);
        if (parsed.deckCode) setDeckCode(parsed.deckCode);
        if (parsed.importedDeck) {
          setImportedDeck(parsed.importedDeck);
          setImportState("success");
          setImportMessage(`${parsed.importedDeck.name}を読み込み済み`);
        }
      }
    } catch {
      // A malformed local snapshot should never block a fresh session.
    }
    setHydrated(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!hydrated || ephemeralMode) return;
    localStorage.setItem("bright-solo-state-v1", JSON.stringify(game));
  }, [game, hydrated, ephemeralMode]);

  useEffect(() => {
    if (!hydrated || ephemeralMode) return;
    localStorage.setItem(
      "bright-solo-inputs-v1",
      JSON.stringify({ deckInput, dDeckInput, territoryInput, deckCode, importedDeck }),
    );
  }, [deckInput, dDeckInput, territoryInput, deckCode, importedDeck, hydrated, ephemeralMode]);

  const cardCatalog = useMemo<CardCatalog>(() => {
    if (!importedDeck) return {};
    return [...importedDeck.main, ...importedDeck.ddeck].reduce<CardCatalog>((catalog, card) => {
      catalog[card.name] = {
        cardId: card.cardId,
        imageUrl: card.imageUrl,
        trigger: card.trigger,
        ace: card.ace,
        kind: card.kind,
      };
      return catalog;
    }, {});
  }, [importedDeck]);

  const parsedDeck = useMemo(() => parseDeck(deckInput, cardCatalog), [deckInput, cardCatalog]);
  const parsedDDeck = useMemo(() => parseDeck(dDeckInput, cardCatalog), [dDeckInput, cardCatalog]);
  const deckStats = useMemo(() => {
    const names = new Map<string, number>();
    parsedDeck.forEach((card) => names.set(card.name, (names.get(card.name) ?? 0) + 1));
    return {
      total: parsedDeck.length,
      busters: parsedDeck.filter((card) => card.trigger === "buster").length,
      shots: parsedDeck.filter((card) => card.trigger === "shot").length,
      overFour: [...names.entries()].filter(([, count]) => count > 4),
    };
  }, [parsedDeck]);

  const legalDeck =
    specialConstruction ||
    (deckStats.total >= 40 &&
      deckStats.total <= 50 &&
      deckStats.busters === 12 &&
      deckStats.shots <= 12 &&
      deckStats.overFour.length === 0 &&
      parsedDDeck.length <= 12);

  function commit(label: string, mutate: (draft: GameState) => void) {
    setHistory((items) => [...items.slice(-39), cloneGame(game)]);
    const draft = cloneGame(game);
    mutate(draft);
    if (label) draft.log = [`${label}`, ...draft.log].slice(0, 80);
    setGame(draft);
  }

  function undo() {
    if (!history.length) return;
    const previous = history[history.length - 1];
    setHistory((items) => items.slice(0, -1));
    setGame(previous);
  }

  async function importPublicDeck() {
    const id = normalizeDeckId(deckCode);
    if (!id) {
      setImportState("error");
      setImportMessage("公開デッキの8文字ID、または公開URLを入力してください。11文字コードは公式ログインが必要です。");
      return;
    }

    setImportState("loading");
    setImportMessage("公開デッキを読み込んでいます…");
    try {
      const response = await fetch(`/api/deck-import?id=${encodeURIComponent(id)}`);
      const payload = (await response.json()) as ImportedDeck & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "デッキを読み込めませんでした。");

      setDeckCode(id);
      setImportedDeck(payload);
      setDeckInput(payload.main.map(deckLine).join("\n"));
      setDDeckInput(payload.ddeck.map(deckLine).join("\n"));
      if (payload.territory) setTerritoryInput(payload.territory.name);
      setImportState("success");
      setImportMessage(`${payload.name}：メイン${payload.main.reduce((sum, card) => sum + card.count, 0)}枚を読み込みました。`);
    } catch (error) {
      setImportState("error");
      setImportMessage(error instanceof Error ? error.message : "デッキを読み込めませんでした。");
    }
  }

  function resetDeckInputs() {
    setDeckInput(demoDeck);
    setDDeckInput("");
    setTerritoryInput("テリトリー");
    setImportedDeck(null);
    setImportState("idle");
    setImportMessage("");
  }

  function beginSetup(force = false) {
    if (!force && !legalDeck) return;
    const deck = shuffle(parsedDeck.map((card) => ({ ...card, id: uid() })));
    const hand = deck.splice(0, 5);
    const fresh = initialGame();
    fresh.status = "mulligan";
    fresh.zones.deck = deck;
    fresh.zones.hand = hand;
    fresh.zones.ddeck = parsedDDeck.map((card) => ({ ...card, id: uid() }));
    fresh.territory.name = territoryInput.trim() || "テリトリー";
    fresh.territory.imageUrl = importedDeck?.territory?.imageUrl;
    fresh.playOrder = game.playOrder;
    fresh.log = ["初手5枚を引きました。キープか引き直しを選択してください。"];
    setHistory([]);
    setGame(fresh);
  }

  function finalizeOpening(mulligan: boolean) {
    const draft = cloneGame(game);
    if (mulligan) {
      const oldHand = [...draft.zones.hand];
      draft.zones.hand = draft.zones.deck.splice(0, 5);
      draft.zones.deck = shuffle([...draft.zones.deck, ...oldHand]);
      draft.mulliganUsed = true;
      draft.log.unshift("手札を1回引き直しました。旧手札を山札へ戻してシャッフルしました。");
    } else {
      draft.log.unshift("初手をキープしました。");
    }
    draft.zones.life = draft.zones.deck.splice(0, 10);
    draft.zones.energy = draft.zones.deck.splice(0, 2);
    draft.status = "playing";
    draft.startedAt = Date.now();
    draft.log.unshift("ライフ10枚・エナジー2枚を置き、ゲームを開始しました。");
    setHistory((items) => [...items, cloneGame(game)]);
    setGame(draft);
  }

  function moveCard(id: string, target: Zone, position: "top" | "bottom" = "bottom") {
    const source = findCard(game, id);
    if (!source || source.zone === target) return;
    commit(`${source.card.name}：${zoneNames[source.zone]} → ${zoneNames[target]}`, (draft) => {
      const card = removeCard(draft, id);
      if (!card) return;
      if (target !== "field" && target !== "energy") card.rested = false;
      if (target !== "field") card.damage = 0;
      if (position === "top") draft.zones[target].unshift(card);
      else draft.zones[target].push(card);
    });
  }

  function drawCards(count: number) {
    commit(`${count}枚ドロー`, (draft) => {
      for (let i = 0; i < count; i += 1) {
        const card = draft.zones.deck.shift();
        if (!card) {
          if (draft.zones.life.length === 0) draft.status = "gameover";
          draft.log.unshift("山札がありません。");
          break;
        }
        draft.zones.hand.push(card);
      }
    });
  }

  function shuffleDeck() {
    commit("山札をシャッフル", (draft) => {
      draft.zones.deck = shuffle(draft.zones.deck);
    });
  }

  function toggleRest(id: string) {
    const entry = findCard(game, id);
    if (!entry) return;
    commit(`${entry.card.name}を${entry.card.rested ? "スタンド" : "レスト"}`, (draft) => {
      const next = findCard(draft, id);
      if (next) next.card.rested = !next.card.rested;
    });
  }

  function addToken() {
    const name = window.prompt("トークン名を入力", "トークン");
    if (!name?.trim()) return;
    commit(`${name.trim()}を生成`, (draft) => {
      draft.zones.field.push({
        id: uid(),
        name: name.trim(),
        trigger: null,
        ace: false,
        kind: "unit",
        rested: false,
        damage: 0,
        counters: 0,
        token: true,
      });
    });
  }

  function showPreview(card: PreviewCard, clientX: number) {
    const side = typeof window !== "undefined" && clientX > window.innerWidth / 2 ? "left" : "right";
    setHoveredCard({ card, side });
  }

  function clearPreview() {
    setHoveredCard(null);
  }

  function openScout(count: number) {
    if (game.status !== "playing" || !game.zones.deck.length) return;
    setScoutState({ top: game.zones.deck.slice(0, count), bottom: [] });
  }

  function moveScoutCard(zone: "top" | "bottom", index: number, direction: -1 | 1) {
    if (!scoutState) return;
    const list = scoutState[zone];
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    setScoutState({ ...scoutState, [zone]: next });
  }

  function toggleScoutZone(from: "top" | "bottom", index: number) {
    if (!scoutState) return;
    const to = from === "top" ? "bottom" : "top";
    const nextFrom = [...scoutState[from]];
    const [card] = nextFrom.splice(index, 1);
    if (!card) return;
    setScoutState({
      ...scoutState,
      [from]: nextFrom,
      [to]: [...scoutState[to], card],
    });
  }

  function dropScoutCard(toZone: "top" | "bottom", toIndex?: number) {
    if (!scoutState || !scoutDrag) return;
    const { zone: fromZone, index: fromIndex } = scoutDrag;
    const nextTop = [...scoutState.top];
    const nextBottom = [...scoutState.bottom];
    const sourceList = fromZone === "top" ? nextTop : nextBottom;
    const [moved] = sourceList.splice(fromIndex, 1);
    if (!moved) {
      setScoutDrag(null);
      return;
    }
    const targetList = toZone === "top" ? nextTop : nextBottom;
    const insertAt = toIndex === undefined ? targetList.length : Math.min(toIndex, targetList.length);
    targetList.splice(insertAt, 0, moved);
    setScoutState({ top: nextTop, bottom: nextBottom });
    setScoutDrag(null);
  }

  function confirmScout() {
    if (!scoutState) return;
    const total = scoutState.top.length + scoutState.bottom.length;
    if (!total) {
      setScoutState(null);
      return;
    }
    commit(`スカウト${total}（上${scoutState.top.length}枚・下${scoutState.bottom.length}枚）`, (draft) => {
      draft.zones.deck.splice(0, total);
      draft.zones.deck.unshift(...scoutState.top);
      draft.zones.deck.push(...scoutState.bottom);
    });
    setScoutState(null);
    clearPreview();
  }

  function takeOneDamage() {
    if (game.status !== "playing") return;
    const flipped: Card[] = [];
    let defeated = false;
    commit("1ダメージ", (draft) => {
      let remaining = 1;
      while (remaining > 0) {
        remaining -= 1;
        const card = draft.zones.life.shift();
        if (!card) {
          draft.status = "gameover";
          defeated = true;
          break;
        }
        card.rested = false;
        card.damage = 0;
        draft.zones.drop.push(card);
        flipped.push(card);
        if (card.trigger === "buster") {
          remaining += 1;
        }
      }
    });
    setDamageResult({ cards: flipped, defeated });
  }

  function addLifeFromDeck() {
    if (!game.zones.deck.length) return;
    commit("山札の上からライフを1枚追加", (draft) => {
      const card = draft.zones.deck.shift();
      if (card) draft.zones.life.unshift(card);
    });
  }

  function restartToMulligan(confirm = true) {
    if (confirm && !window.confirm("現在の盤面を初期化して、マリガン選択からやり直しますか？")) return;
    setInspector(null);
    setInspectSearch("");
    setScoutState(null);
    setHoveredCard(null);
    setDamageResult(null);
    setShowDeckEditor(false);
    if (parsedDeck.length) {
      beginSetup(true);
    } else {
      const fresh = initialGame();
      fresh.playOrder = game.playOrder;
      setGame(fresh);
      setHistory([]);
    }
  }

  const shortcutRef = useRef<{
    enabled: boolean;
    draw: () => void;
    damage: () => void;
    undo: () => void;
  }>({
    enabled: false,
    draw: () => undefined,
    damage: () => undefined,
    undo: () => undefined,
  });

  useEffect(() => {
    shortcutRef.current = {
      enabled:
        game.status === "playing" &&
        !showDeckEditor &&
        !inspector &&
        !scoutState &&
        !damageResult,
      draw: () => drawCards(1),
      damage: () => takeOneDamage(),
      undo: () => undo(),
    };
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!shortcutRef.current.enabled) return;

      if (event.key === "Enter") {
        event.preventDefault();
        shortcutRef.current.draw();
      } else if (event.key === " ") {
        event.preventDefault();
        shortcutRef.current.damage();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        shortcutRef.current.undo();
      }
    }

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, []);

  const filteredInspectorCards = inspector
    ? game.zones[inspector].filter((card) =>
        card.name.toLocaleLowerCase("ja").includes(inspectSearch.toLocaleLowerCase("ja")),
      )
    : [];

  if (!hydrated) {
    return (
      <main className="loading-screen">
        <div className="loading-mark">BD</div>
        <p>プレイマットを準備中…</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-kicker">BRIGHT SOLO LAB</span>
          <h1>一人回し</h1>
        </div>

        <div className="top-actions">
          <button className="icon-button" onClick={undo} disabled={!history.length} title="ショートカット: Backspace">
            ↶ <span>戻す</span>
          </button>
        </div>
      </header>

      <div className="play-layout">
          <aside className="left-rail">
            <button
              className={`pile deck-pile ${deckDragPos ? `is-drag-${deckDragPos}` : ""}`}
              onClick={() => setInspector("deck")}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const rect = event.currentTarget.getBoundingClientRect();
                const pos = event.clientY < rect.top + rect.height / 2 ? "top" : "bottom";
                if (deckDragPos !== pos) setDeckDragPos(pos);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                  setDeckDragPos(null);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                const pos = event.clientY < rect.top + rect.height / 2 ? "top" : "bottom";
                setDeckDragPos(null);
                const id = event.dataTransfer.getData("text/card-id");
                if (id) moveCard(id, "deck", pos);
              }}
              title="クリックで閲覧 / 上半分にドロップで山札上・下半分で山札下"
            >
              {deckDragPos === "top" && <span className="deck-drop-hint top">▲ 山札の上へ</span>}
              {deckDragPos === "bottom" && <span className="deck-drop-hint bottom">▼ 山札の下へ</span>}
              <span className="pile-count">{game.zones.deck.length}</span>
              <span className="pile-label">DECK</span>
            </button>
            <div className="rail-buttons">
              <button onClick={shuffleDeck}>シャッフル</button>
              <button onClick={() => setInspector("deck")}>山札を見る</button>
            </div>
            <div className="scout-controls">
              <span>スカウト</span>
              <div>
                {[1, 2, 3].map((count) => (
                  <button
                    key={count}
                    onClick={() => openScout(count)}
                    disabled={game.zones.deck.length === 0}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <button
              className={`pile life-pile ${isLifeDragOver ? "is-drag-over" : ""}`}
              onClick={() => setInspector("life")}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (!isLifeDragOver) setIsLifeDragOver(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                  setIsLifeDragOver(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsLifeDragOver(false);
                const id = event.dataTransfer.getData("text/card-id");
                if (id) moveCard(id, "life", "top");
              }}
              title="クリックで閲覧 / カードをドロップでライフの先頭へ"
            >
              <span className="pile-count">{game.zones.life.length}</span>
              <span className="pile-label">LIFE</span>
              <span className={`zone-state ${game.zones.life.length <= 5 ? "red" : "yellow"}`}>
                {game.zones.life.length <= 5 ? "RED" : "YELLOW"}
              </span>
            </button>
            <div className="damage-controls">
              <button className="span-two" onClick={addLifeFromDeck} aria-label="ライフを1枚追加">
                ライフ ＋1
              </button>
            </div>

            <button className="mini-pile" onClick={() => setInspector("ddeck")}>
              <span>D DECK</span><b>{game.zones.ddeck.length}</b>
            </button>
            <button
              className="draw-button damage-action-button"
              onClick={takeOneDamage}
              disabled={game.status === "gameover"}
              title="ショートカット: Space"
            >
              <span>LIFE {game.zones.life.length}</span>
              <strong>1ダメージ</strong>
              <i>!</i>
            </button>
          </aside>

          <div className="board-wrap">
            <section className="deck-bar" aria-label="デッキ入力">
              <div className="deck-bar-import">
                <span className="eyebrow">DECK</span>
                <input
                  className="text-input deck-bar-input"
                  value={deckCode}
                  onChange={(event) => setDeckCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void importPublicDeck();
                  }}
                  placeholder="公開デッキID (例: LZ9PEQ5X)"
                  aria-label="公開デッキIDまたは公開URL"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                <button
                  className="deck-bar-btn"
                  onClick={() => void importPublicDeck()}
                  disabled={importState === "loading"}
                >
                  {importState === "loading" ? "読込中…" : "読込"}
                </button>
                <span className={`deck-bar-status ${importState}`}>
                  {importMessage || `${territoryInput}（${deckStats.total}枚）`}
                </span>
              </div>
              <div className="deck-bar-actions">
                <button className="deck-bar-btn" onClick={() => setShowDeckEditor(true)}>
                  デッキ編集
                </button>
                <button
                  className="deck-bar-start"
                  onClick={() => restartToMulligan(game.status !== "setup")}
                  disabled={!parsedDeck.length}
                >
                  {game.status === "setup" ? "開始 →" : "再スタート"}
                </button>
              </div>
            </section>

            <section className="game-board">
              <DropSurface className="territory-column" label="テリトリー" onDropCard={(id) => moveCard(id, "territory")}>
                <span className="zone-title">TERRITORY</span>
                <button
                  className={`territory-card ${game.territory.imageUrl ? "has-image" : ""} ${game.territory.opened ? "opened" : ""} ${game.territory.rested ? "is-rested" : ""}`}
                  onMouseEnter={(event) =>
                    showPreview(
                      {
                        name: game.territory.name,
                        imageUrl: game.territory.imageUrl,
                        badge: "TERRITORY",
                        trigger: null,
                      },
                      event.clientX,
                    )
                  }
                  onMouseLeave={clearPreview}
                  onDoubleClick={() =>
                    commit("テリトリーの表示状態を変更", (draft) => {
                      draft.territory.opened = !draft.territory.opened;
                    })
                  }
                >
                  {game.territory.imageUrl && (
                    <img className="territory-art" src={game.territory.imageUrl} alt="" draggable={false} referrerPolicy="no-referrer" />
                  )}
                  <span>{game.territory.opened ? "OPEN" : "CLOSED"}</span>
                  <strong>{game.territory.name}</strong>
                  <small>{game.territory.rested ? "REST" : "STAND"}</small>
                </button>
                <div className="territory-actions">
                  <button
                    onClick={() =>
                      commit(game.territory.opened ? "テリトリーを閉じる" : "テリトリーを開放", (draft) => {
                        draft.territory.opened = !draft.territory.opened;
                      })
                    }
                  >
                    {game.territory.opened ? "閉じる" : "開放"}
                  </button>
                  <button
                    onClick={() =>
                      commit("テリトリーの向きを変更", (draft) => {
                        draft.territory.rested = !draft.territory.rested;
                      })
                    }
                  >
                    {game.territory.rested ? "スタンド" : "レスト"}
                  </button>
                </div>
                {game.zones.territory.length > 0 && (
                  <div className="territory-cards" aria-label="テリトリー上のカード">
                    {game.zones.territory.map((card) => (
                      <CardTile
                        key={card.id}
                        card={card}
                        zone="territory"
                        selected={false}
                        onSelect={() => undefined}
                        onHover={(event) =>
                          showPreview(
                            { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                            event.clientX,
                          )
                        }
                        onLeave={clearPreview}
                      />
                    ))}
                  </div>
                )}
              </DropSurface>

              <DropSurface className="field-zone" label="フィールド" onDropCard={(id) => moveCard(id, "field")}>
                <div className="zone-heading">
                  <div><span className="zone-title">FIELD</span><b>{game.zones.field.length}</b></div>
                  <button onClick={addToken}>＋ トークン</button>
                </div>
                <div className="card-grid field-grid">
                  {game.zones.field.map((card) => (
                    <CardTile
                      key={card.id}
                      card={card}
                      zone="field"
                      selected={false}
                      onSelect={() => undefined}
                      onQuickToggle={() => toggleRest(card.id)}
                      onHover={(event) =>
                        showPreview(
                          { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                          event.clientX,
                        )
                      }
                      onLeave={clearPreview}
                    />
                  ))}
                  {!game.zones.field.length && <p className="zone-placeholder">手札からドラッグ、またはカードを選択して登場</p>}
                </div>
              </DropSurface>

              <DropSurface className="energy-zone" label="エナジー" onDropCard={(id) => moveCard(id, "energy")}>
                <div className="zone-heading">
                  <div>
                    <span className="zone-title">ENERGY</span>
                    <b>{game.zones.energy.filter((card) => !card.rested).length} / {game.zones.energy.length}</b>
                  </div>
                  <span className="available">
                    右クリック：レスト切替
                  </span>
                </div>
                <div className="card-grid energy-grid">
                  {game.zones.energy.map((card) => (
                    <CardTile
                      key={card.id}
                      card={card}
                      zone="energy"
                      selected={false}
                      onSelect={() => undefined}
                      onQuickToggle={() => toggleRest(card.id)}
                      onHover={(event) =>
                        showPreview(
                          { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                          event.clientX,
                        )
                      }
                      onLeave={clearPreview}
                    />
                  ))}
                </div>
              </DropSurface>
            </section>

            <DropSurface className="hand-zone" label="手札" onDropCard={(id) => moveCard(id, "hand")}>
              <div className="zone-heading hand-heading">
                <div><span className="zone-title">HAND</span><b>{game.zones.hand.length}</b></div>
                <span className={game.zones.hand.length > 5 ? "hand-over" : ""}>終了時上限 5</span>
              </div>
              <div className="hand-scroll">
                {game.zones.hand.map((card) => (
                  <CardTile
                    key={card.id}
                    card={card}
                    zone="hand"
                    selected={false}
                    onSelect={() => undefined}
                    onHover={(event) =>
                      showPreview(
                        { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                        event.clientX,
                      )
                    }
                    onLeave={clearPreview}
                  />
                ))}
                {!game.zones.hand.length && <p className="zone-placeholder">手札はありません</p>}
              </div>
            </DropSurface>
          </div>

          <aside className="right-rail">
            {(
              [
                { zone: "drop", label: "ドロップ", title: "DROP", className: "drop-panel", emptyText: "空" },
                { zone: "remove", label: "リムーブ", title: "REMOVE", className: "remove-panel", emptyText: "空" },
              ] as const
            ).map(({ zone, label, title, className, emptyText }) => {
              const groups = groupCardsByName(game.zones[zone]);
              return (
                <DropSurface
                  key={zone}
                  className={`pile-panel ${className}`}
                  label={label}
                  onDropCard={(id) => moveCard(id, zone)}
                >
                  <div className="zone-heading">
                    <div>
                      <span className="zone-title">{title}</span>
                      <b>{game.zones[zone].length}</b>
                    </div>
                    <button onClick={() => setInspector(zone)}>一覧</button>
                  </div>
                  <div className="pile-card-grid">
                    {groups.map((group) => (
                      <div className="card-group-stack" key={group[0].id}>
                        {group.length > 1 && <span className="stack-count">×{group.length}</span>}
                        {group.map((card) => (
                          <CardTile
                            key={card.id}
                            card={card}
                            zone={zone}
                            selected={false}
                            onSelect={() => undefined}
                            onHover={(event) =>
                              showPreview(
                                { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                                event.clientX,
                              )
                            }
                            onLeave={clearPreview}
                          />
                        ))}
                      </div>
                    ))}
                    {!groups.length && <p className="zone-placeholder">{emptyText}</p>}
                  </div>
                </DropSurface>
              );
            })}
            {
              /* Keep the big draw button anchored at the bottom-right */
            }
            <button
              className="draw-button"
              onClick={() => drawCards(1)}
              disabled={game.status === "gameover"}
              title="ショートカット: Enter"
            >
              <span>DECK {game.zones.deck.length}</span>
              <strong>1枚引く</strong>
              <i>↓</i>
            </button>
          </aside>
        </div>

      {game.status === "mulligan" && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mulligan-title">
          <section className="modal mulligan-modal">
            <span className="eyebrow">OPENING HAND</span>
            <h2 id="mulligan-title">初手を確認</h2>
            <p>引き直しは1ゲームにつき1回。新しい5枚を引いてから、旧手札を山札へ戻してシャッフルします。</p>
            <div className="mulligan-cards">
              {game.zones.hand.map((card) => (
                <CardTile
                  key={card.id}
                  card={card}
                  zone="hand"
                  selected={false}
                  onSelect={() => undefined}
                  onHover={(event) =>
                    showPreview(
                      { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                      event.clientX,
                    )
                  }
                  onLeave={clearPreview}
                />
              ))}
            </div>
            <div className="modal-actions">
              <button className="secondary-button" onClick={() => finalizeOpening(true)}>5枚すべて引き直す</button>
              <button className="primary-button" onClick={() => finalizeOpening(false)}>この手札で開始 <span>→</span></button>
            </div>
          </section>
        </div>
      )}

      {damageResult && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trigger-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDamageResult(null);
              clearPreview();
            }
          }}
        >
          <section className="modal damage-result-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">DAMAGE RESULT</span>
                <h2 id="trigger-title">
                  {damageResult.cards.length === 0
                    ? "ライフ0で敗北"
                    : damageResult.cards.some((c) => c.trigger === "buster")
                      ? `バスター連鎖（計${damageResult.cards.length}枚ドロップ）`
                      : "1ダメージ結果（ドロップ済み）"}
                </h2>
              </div>
            </div>
            <div className="damage-result-cards">
              {damageResult.cards.map((card, index) => (
                <div className="damage-result-item" key={card.id}>
                  <span className="damage-result-step">
                    {index + 1}枚目
                    {card.trigger === "buster" ? " · BUSTER (+1)" : card.trigger === "shot" ? " · SHOT" : ""}
                  </span>
                  <CardTile
                    card={card}
                    zone="drop"
                    selected={false}
                    onSelect={() => undefined}
                    onHover={(event) =>
                      showPreview(
                        { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                        event.clientX,
                      )
                    }
                    onLeave={clearPreview}
                  />
                  {card.trigger === "shot" && (
                    <button
                      className="damage-shot-button"
                      onClick={() => {
                        moveCard(card.id, "field");
                        setDamageResult(null);
                        clearPreview();
                      }}
                    >
                      ショットをフィールドへ
                    </button>
                  )}
                </div>
              ))}
              {damageResult.defeated && (
                <p className="damage-defeated-note">ライフが0枚になったため敗北条件に到達しました。</p>
              )}
            </div>
          </section>
        </div>
      )}

      {inspector && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspector-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setInspector(null);
              setInspectSearch("");
              clearPreview();
            }
          }}
        >
          <section className="modal inspector-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">ZONE INSPECTOR</span>
                <h2 id="inspector-title">{zoneNames[inspector]} <small>{game.zones[inspector].length}枚</small></h2>
              </div>
            </div>
            <input
              className="text-input"
              placeholder="カード名を絞り込み"
              value={inspectSearch}
              onChange={(event) => setInspectSearch(event.target.value)}
              autoFocus
            />
            <p className="inspector-note">山札・ライフは左上が先頭です。</p>
            <div className="inspector-grid">
              {filteredInspectorCards.map((card, index) => (
                <div className="inspector-item" key={card.id}>
                  <span>{index + 1}</span>
                  <CardTile
                    card={card}
                    zone={inspector}
                    selected={false}
                    onSelect={() => undefined}
                    onHover={(event) =>
                      showPreview(
                        { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                        event.clientX,
                      )
                    }
                    onLeave={clearPreview}
                  />
                </div>
              ))}
              {!filteredInspectorCards.length && <p className="zone-placeholder">カードがありません</p>}
            </div>
          </section>
        </div>
      )}

      {scoutState && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scout-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setScoutState(null);
              clearPreview();
            }
          }}
        >
          <section className="modal scout-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">SCOUT {scoutState.top.length + scoutState.bottom.length}</span>
                <h2 id="scout-title">
                  山札の上から{scoutState.top.length + scoutState.bottom.length}枚を確認
                </h2>
              </div>
            </div>
            <p className="inspector-note">
              カードをドラッグまたはボタンで「山札の上」「山札の下」へ移動・並べ替えできます。
            </p>

            {(
              [
                { key: "top", title: "山札の上（左が一番上）", moveLabel: "↓ 下へ" },
                { key: "bottom", title: "山札の下（右が一番下）", moveLabel: "↑ 上へ" },
              ] as const
            ).map(({ key, title, moveLabel }) => {
              const list = scoutState[key];
              return (
                <div
                  className={`scout-section ${scoutDrag ? "is-drop-ready" : ""}`}
                  key={key}
                  onDragOver={(event) => {
                    if (!scoutDrag) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(event) => {
                    if (!scoutDrag) return;
                    event.preventDefault();
                    dropScoutCard(key);
                  }}
                >
                  <div className="scout-section-head">
                    <span>{title}</span>
                    <b>{list.length}枚</b>
                  </div>
                  <div className="scout-cards">
                    {list.map((card, index) => (
                      <div
                        className={`scout-slot ${scoutDrag?.zone === key && scoutDrag.index === index ? "is-dragging" : ""}`}
                        key={card.id}
                        onDragStartCapture={() => setScoutDrag({ zone: key, index })}
                        onDragEndCapture={() => setScoutDrag(null)}
                        onDragOver={(event) => {
                          if (!scoutDrag) return;
                          event.preventDefault();
                          event.stopPropagation();
                          event.dataTransfer.dropEffect = "move";
                        }}
                        onDrop={(event) => {
                          if (!scoutDrag) return;
                          event.preventDefault();
                          event.stopPropagation();
                          dropScoutCard(key, index);
                        }}
                      >
                        <span className="scout-order">{index + 1}</span>
                        <CardTile
                          card={card}
                          zone="deck"
                          selected={false}
                          onSelect={() => undefined}
                          onHover={(event) =>
                            showPreview(
                              { name: card.name, imageUrl: card.imageUrl, badge: cardBadge(card), trigger: card.trigger },
                              event.clientX,
                            )
                          }
                          onLeave={clearPreview}
                        />
                        <div className="scout-move-buttons">
                          <button
                            onClick={() => moveScoutCard(key, index, -1)}
                            disabled={index === 0}
                            aria-label={`${card.name}を左へ`}
                          >
                            ←
                          </button>
                          <button
                            onClick={() => moveScoutCard(key, index, 1)}
                            disabled={index === list.length - 1}
                            aria-label={`${card.name}を右へ`}
                          >
                            →
                          </button>
                        </div>
                        <button className="scout-zone-toggle" onClick={() => toggleScoutZone(key, index)}>
                          {moveLabel}
                        </button>
                      </div>
                    ))}
                    {!list.length && <p className="zone-placeholder">ここに置くカードはありません</p>}
                  </div>
                </div>
              );
            })}

            <div className="modal-actions">
              <button className="primary-button" onClick={confirmScout}>
                この順番で戻す <span>→</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {showDeckEditor && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deck-editor-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowDeckEditor(false);
              clearPreview();
            }
          }}
        >
          <section className="modal deck-panel deck-editor-modal">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">DECK EDITOR</span>
                <h3 id="deck-editor-title">デッキ編集</h3>
              </div>
              <button className="text-button" onClick={resetDeckInputs}>
                サンプルに戻す
              </button>
            </div>

            <div className="deck-code-panel">
              <div className="deck-code-row">
                <input
                  className="text-input deck-code-input"
                  value={deckCode}
                  onChange={(event) => setDeckCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void importPublicDeck();
                  }}
                  placeholder="例：LZ9PEQ5X"
                  aria-label="公開デッキIDまたは公開URL"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                <button
                  className="import-button"
                  onClick={() => void importPublicDeck()}
                  disabled={importState === "loading"}
                >
                  {importState === "loading" ? "読込中…" : "画像付きで読込"}
                </button>
              </div>
              {importMessage && (
                <p className={`import-message ${importState}`} aria-live="polite">
                  {importState === "success" ? "✓ " : importState === "error" ? "! " : ""}
                  {importMessage}
                </p>
              )}
              {importedDeck && (
                <div className="import-preview" aria-label={`${importedDeck.name}のカード画像`}>
                  <div className="import-preview-heading">
                    <span>{importedDeck.name}</span>
                    <small>{importedDeck.main.length}種</small>
                  </div>
                  <div className="import-card-strip">
                    {[...(importedDeck.territory ? [importedDeck.territory] : []), ...importedDeck.main].map((card) => (
                      <div
                        className="import-card"
                        key={`${card.cardId}-${card.name}`}
                        title={`${card.name} ×${card.count}`}
                        onMouseEnter={(event) =>
                          showPreview(
                            {
                              name: card.name,
                              imageUrl: card.imageUrl,
                              badge: card.trigger === "buster" ? "BUSTER" : card.trigger === "shot" ? "SHOT" : card.ace ? "ACE" : "CARD",
                              trigger: card.trigger,
                            },
                            event.clientX,
                          )
                        }
                        onMouseLeave={clearPreview}
                      >
                        <img src={card.imageUrl} alt={card.name} loading="lazy" referrerPolicy="no-referrer" />
                        <span>×{card.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <label className="field-label" htmlFor="territory-name">
              テリトリー名
            </label>
            <input
              id="territory-name"
              className="text-input"
              value={territoryInput}
              onChange={(event) => setTerritoryInput(event.target.value)}
              placeholder="使用するテリトリー"
            />

            <div className="list-heading">
              <label className="field-label" htmlFor="deck-list">
                メインデッキ
              </label>
              <span>形式：4 カード名 [U][A][B]</span>
            </div>
            <textarea
              id="deck-list"
              className="deck-input"
              value={deckInput}
              onChange={(event) => setDeckInput(event.target.value)}
              spellCheck={false}
              aria-describedby="deck-format-help"
            />
            <p id="deck-format-help" className="format-help">
              タグ：<b>[U]</b> ユニット　<b>[C]</b> コマンド　<b>[A]</b> エース　
              <b>[B]</b> バスター　<b>[S]</b> ショット
            </p>

            <details className="ddeck-details">
              <summary>Dデッキを入力（任意・0〜12枚）</summary>
              <textarea
                className="deck-input compact"
                value={dDeckInput}
                onChange={(event) => setDDeckInput(event.target.value)}
                spellCheck={false}
                placeholder="1 Dデッキのカード名"
              />
            </details>

            <div className="deck-checks">
              <span className={deckStats.total >= 40 && deckStats.total <= 50 ? "ok" : "warn"}>
                {deckStats.total} / 40–50枚
              </span>
              <span className={deckStats.busters === 12 ? "ok" : "warn"}>
                B {deckStats.busters} / 12
              </span>
              <span className={deckStats.shots <= 12 ? "ok" : "warn"}>
                S {deckStats.shots} / 最大12
              </span>
              <span className={deckStats.overFour.length === 0 ? "ok" : "warn"}>
                同名4枚制限 {deckStats.overFour.length ? "×" : "✓"}
              </span>
            </div>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={specialConstruction}
                onChange={(event) => setSpecialConstruction(event.target.checked)}
              />
              <span>
                カード能力による特殊な構築条件を使用
                <small>通常の枚数・トリガー検査を解除します</small>
              </span>
            </label>

            <div className="start-row">
              <button
                className="primary-button"
                onClick={() => {
                  beginSetup(true);
                  setShowDeckEditor(false);
                }}
                disabled={!legalDeck}
              >
                シャッフルして開始 <span>→</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {hoveredCard && (
        <aside className={`hover-card-preview ${hoveredCard.side}`} aria-hidden="true">
          {hoveredCard.card.imageUrl ? (
            <img src={hoveredCard.card.imageUrl} alt={hoveredCard.card.name} referrerPolicy="no-referrer" />
          ) : (
            <div className="hover-card-fallback">
              <span className={`card-badge ${hoveredCard.card.trigger ?? ""}`}>{hoveredCard.card.badge}</span>
              <strong>{hoveredCard.card.name}</strong>
            </div>
          )}
          <div className="hover-card-caption">
            <strong>{hoveredCard.card.name}</strong>
          </div>
        </aside>
      )}

      {game.status === "gameover" && (
        <div className="gameover-banner" role="status">
          <div><span>GAME CHECK</span><strong>敗北条件に到達しました</strong></div>
          <button onClick={undo}>直前に戻す</button>
          <button onClick={() => restartToMulligan(false)}>新しいゲーム</button>
        </div>
      )}
    </main>
  );
}
