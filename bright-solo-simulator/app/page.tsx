"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState } from "react";

type Phase = "stand" | "draw" | "main" | "attack" | "end";
type Zone =
  | "deck"
  | "hand"
  | "life"
  | "energy"
  | "field"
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
  turn: number;
  phase: Phase;
  playOrder: "first" | "second";
  territory: {
    name: string;
    imageUrl?: string;
    opened: boolean;
    rested: boolean;
  };
  mulliganUsed: boolean;
  energyPlaced: boolean;
  opponentLife: number;
  revealed: Card | null;
  damageRemaining: number;
  log: string[];
  startedAt: number | null;
};

type SelectedCard = { id: string; zone: Zone } | null;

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

const phaseNames: Record<Phase, string> = {
  stand: "スタンド",
  draw: "ドロー",
  main: "メイン",
  attack: "アタック",
  end: "エンド",
};

const phaseOrder: Phase[] = ["stand", "draw", "main", "attack", "end"];

const zoneNames: Record<Zone, string> = {
  deck: "山札",
  hand: "手札",
  life: "ライフ",
  energy: "エナジー",
  field: "フィールド",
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
  drop: [],
  remove: [],
  ddeck: [],
});

const initialGame = (): GameState => ({
  status: "setup",
  zones: emptyZones(),
  turn: 1,
  phase: "stand",
  playOrder: "first",
  territory: { name: "テリトリー", opened: false, rested: false },
  mulliganUsed: false,
  energyPlaced: false,
  opponentLife: 10,
  revealed: null,
  damageRemaining: 0,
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

function CardTile({
  card,
  zone,
  selected,
  onSelect,
  onQuickToggle,
}: {
  card: Card;
  zone: Zone;
  selected: boolean;
  onSelect: () => void;
  onQuickToggle?: () => void;
}) {
  return (
    <button
      className={`card-tile ${card.imageUrl ? "has-image" : ""} ${selected ? "is-selected" : ""} ${card.rested ? "is-rested" : ""}`}
      onClick={onSelect}
      onDoubleClick={onQuickToggle}
      onContextMenu={(event) => {
        if (zone !== "energy" || !onQuickToggle) return;
        event.preventDefault();
        onQuickToggle();
      }}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/card-id", card.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      aria-pressed={selected}
      aria-label={`${card.name}、${zoneNames[zone]}、${card.rested ? "レスト" : "スタンド"}`}
      title={zone === "energy" ? "右クリックでレスト／スタンド" : undefined}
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
  return (
    <section
      className={`drop-surface ${className}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        event.preventDefault();
        const id = event.dataTransfer.getData("text/card-id");
        if (id) onDropCard(id);
      }}
      aria-label={label}
    >
      {children}
    </section>
  );
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export default function Home() {
  const [game, setGame] = useState<GameState>(initialGame);
  const [history, setHistory] = useState<GameState[]>([]);
  const [selected, setSelected] = useState<SelectedCard>(null);
  const [deckInput, setDeckInput] = useState(demoDeck);
  const [dDeckInput, setDDeckInput] = useState("");
  const [territoryInput, setTerritoryInput] = useState("テリトリー");
  const [deckCode, setDeckCode] = useState("LZ9PEQ5X");
  const [importedDeck, setImportedDeck] = useState<ImportedDeck | null>(null);
  const [importState, setImportState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [importMessage, setImportMessage] = useState("");
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [specialConstruction, setSpecialConstruction] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [inspector, setInspector] = useState<Zone | null>(null);
  const [inspectSearch, setInspectSearch] = useState("");
  const [endWarning, setEndWarning] = useState(false);
  const [now, setNow] = useState(0);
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
      if (saved) setGame(JSON.parse(saved) as GameState);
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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const selectedEntry = selected ? findCard(game, selected.id) : null;
  const elapsed = game.startedAt ? Math.max(0, Math.floor((now - game.startedAt) / 1000)) : 0;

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
    setSelected(null);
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

  function beginSetup() {
    if (!legalDeck) return;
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
    setSelected(null);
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
      if (source.zone === "hand" && target === "energy") draft.energyPlaced = true;
    });
    setSelected(null);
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

  function adjustCard(id: string, key: "damage" | "counters", amount: number) {
    const entry = findCard(game, id);
    if (!entry) return;
    commit(`${entry.card.name}：${key === "damage" ? "ダメージ" : "カウンター"} ${amount > 0 ? "+" : ""}${amount}`, (draft) => {
      const next = findCard(draft, id);
      if (next) next.card[key] = Math.max(0, next.card[key] + amount);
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

  function advancePhase(ignoreHandLimit = false) {
    if (game.status !== "playing") return;
    if (game.phase === "end") {
      if (game.zones.hand.length > 5 && !ignoreHandLimit) {
        setEndWarning(true);
        return;
      }
      commit(`ターン${game.turn + 1}開始`, (draft) => {
        draft.turn += 1;
        draft.phase = "stand";
        draft.energyPlaced = false;
        draft.zones.field.forEach((card) => {
          card.rested = false;
          card.damage = 0;
        });
        draft.zones.energy.forEach((card) => (card.rested = false));
        draft.territory.rested = false;
      });
      setEndWarning(false);
      return;
    }

    const currentIndex = phaseOrder.indexOf(game.phase);
    const nextPhase = phaseOrder[currentIndex + 1];
    commit(`${phaseNames[nextPhase]}フェイズ`, (draft) => {
      draft.phase = nextPhase;
      if (nextPhase === "draw") {
        if (draft.turn === 1 && draft.playOrder === "first") {
          draft.log.unshift("先攻第1ターンのドローをスキップしました。");
        } else {
          const card = draft.zones.deck.shift();
          if (card) draft.zones.hand.push(card);
          else if (draft.zones.life.length === 0) draft.status = "gameover";
        }
      }
    });
  }

  function startDamage(count: number) {
    if (game.revealed || game.status !== "playing") return;
    commit(`${count}ダメージ：トリガーチェック開始`, (draft) => {
      const card = draft.zones.life.shift();
      if (!card) {
        draft.status = "gameover";
        draft.log.unshift("ライフ0枚の状態でダメージ。敗北です。");
        return;
      }
      draft.revealed = card;
      draft.damageRemaining = Math.max(0, count - 1);
    });
  }

  function continueDamage(draft: GameState) {
    if (draft.damageRemaining <= 0) {
      draft.revealed = null;
      return;
    }
    const card = draft.zones.life.shift();
    draft.damageRemaining -= 1;
    if (!card) {
      draft.revealed = null;
      draft.status = "gameover";
      draft.log.unshift("ライフ0枚の状態でダメージ。敗北です。");
      return;
    }
    draft.revealed = card;
  }

  function resolveTrigger(target: "drop" | "hand" | "field", busterExtra = false) {
    if (!game.revealed) return;
    const name = game.revealed.name;
    commit(`${name}のトリガーチェックを解決`, (draft) => {
      const card = draft.revealed;
      if (!card) return;
      card.rested = false;
      draft.zones[target].push(card);
      draft.revealed = null;
      if (busterExtra) draft.damageRemaining += 1;
      continueDamage(draft);
    });
  }

  function addLifeFromDeck() {
    if (!game.zones.deck.length) return;
    commit("山札の上からライフを1枚追加", (draft) => {
      const card = draft.zones.deck.shift();
      if (card) draft.zones.life.unshift(card);
    });
  }

  function attackWith(id: string, hit: number) {
    const entry = findCard(game, id);
    if (!entry || entry.zone !== "field") return;
    commit(`${entry.card.name}でアタック（HIT ${hit}）`, (draft) => {
      const card = findCard(draft, id)?.card;
      if (card) card.rested = true;
      draft.opponentLife = Math.max(0, draft.opponentLife - hit);
      if (draft.opponentLife === 0) draft.log.unshift("想定相手のライフが0。次のダメージで勝利圏内です。");
    });
  }

  function dealOpponentDamage(amount: number) {
    commit(`想定相手ライフ ${amount > 0 ? `−${amount}` : "+1"}`, (draft) => {
      draft.opponentLife = Math.max(0, draft.opponentLife - amount);
    });
  }

  function resetGame() {
    if (!window.confirm("現在の盤面を終了して、デッキ入力画面に戻りますか？")) return;
    const fresh = initialGame();
    fresh.playOrder = game.playOrder;
    setGame(fresh);
    setHistory([]);
    setSelected(null);
  }

  const nextPhaseLabel =
    game.phase === "end"
      ? "次ターンへ"
      : `次へ：${phaseNames[phaseOrder[phaseOrder.indexOf(game.phase) + 1]]}`;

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

        {game.status !== "setup" && (
          <div className="turn-console" aria-label="ターン情報">
            <span className="turn-number">TURN {game.turn}</span>
            <div className="phase-track">
              {phaseOrder.map((phase) => (
                <span key={phase} className={game.phase === phase ? "active" : ""}>
                  {phaseNames[phase]}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="top-actions">
          {game.status !== "setup" && <span className="timer">{formatTime(elapsed)}</span>}
          <button className="icon-button" onClick={undo} disabled={!history.length}>
            ↶ <span>戻す</span>
          </button>
          <button className="icon-button" onClick={() => setShowRules(true)}>
            ? <span>ルール</span>
          </button>
          {game.status !== "setup" && (
            <button className="icon-button danger" onClick={resetGame}>
              × <span>終了</span>
            </button>
          )}
        </div>
      </header>

      {game.status === "setup" ? (
        <div className="setup-layout">
          <section className="setup-hero">
            <div className="signal-line"><span /> SOLO PLAY TOOL</div>
            <h2>
              盤面を止めない。
              <br />
              <em>思考だけを回す。</em>
            </h2>
            <p>
              初手・引き直し・ライフ10枚・初期エナジー2枚・先攻初回ドローなし。
              公式総合ルール Ver.6.8.0 の基本手順に合わせた、自由操作型の一人回し盤です。
            </p>
            <div className="feature-row">
              <span>自動セットアップ</span>
              <span>トリガーチェック</span>
              <span>盤面を自動保存</span>
            </div>
          </section>

          <section className="deck-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">01 / DECK LOAD</span>
                <h3>デッキを入力</h3>
              </div>
              <button className="text-button" onClick={resetDeckInputs}>
                サンプルに戻す
              </button>
            </div>

            <div className="deck-code-panel">
              <div className="deck-code-copy">
                <span>PUBLIC DECK IMPORT</span>
                <strong>公開デッキIDから画像付きで読み込む</strong>
                <small>公式デッキ公開URLの「hashid=」に続く8文字にも対応</small>
              </div>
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
                      <div className="import-card" key={`${card.cardId}-${card.name}`} title={`${card.name} ×${card.count}`}>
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
              <div className="order-switch" role="group" aria-label="先攻後攻">
                <button
                  className={game.playOrder === "first" ? "active" : ""}
                  onClick={() => setGame((current) => ({ ...current, playOrder: "first" }))}
                >
                  先攻
                </button>
                <button
                  className={game.playOrder === "second" ? "active" : ""}
                  onClick={() => setGame((current) => ({ ...current, playOrder: "second" }))}
                >
                  後攻
                </button>
              </div>
              <button className="primary-button" onClick={beginSetup} disabled={!legalDeck}>
                シャッフルして開始 <span>→</span>
              </button>
            </div>
            {!legalDeck && (
              <p className="validation-note">
                通常構築ではメイン40〜50枚、バスターちょうど12枚、ショット最大12枚、同名4枚までです。
              </p>
            )}
          </section>
        </div>
      ) : (
        <div className="play-layout">
          <aside className="left-rail">
            <button className="pile deck-pile" onClick={() => setInspector("deck")}>
              <span className="pile-count">{game.zones.deck.length}</span>
              <span className="pile-label">DECK</span>
            </button>
            <div className="rail-buttons">
              <button onClick={() => drawCards(1)}>1枚引く</button>
              <button onClick={() => drawCards(2)}>2枚引く</button>
              <button onClick={shuffleDeck}>シャッフル</button>
              <button onClick={() => setInspector("deck")}>山札を見る</button>
            </div>

            <button className="pile life-pile" onClick={() => setInspector("life")}>
              <span className="pile-count">{game.zones.life.length}</span>
              <span className="pile-label">LIFE</span>
              <span className={`zone-state ${game.zones.life.length <= 5 ? "red" : "yellow"}`}>
                {game.zones.life.length <= 5 ? "RED" : "YELLOW"}
              </span>
            </button>
            <div className="damage-controls">
              <span>受けるダメージ</span>
              <div>
                {[1, 2, 3].map((amount) => (
                  <button key={amount} onClick={() => startDamage(amount)}>
                    {amount}
                  </button>
                ))}
                <button onClick={addLifeFromDeck}>＋</button>
              </div>
            </div>

            <button className="mini-pile" onClick={() => setInspector("ddeck")}>
              <span>D DECK</span><b>{game.zones.ddeck.length}</b>
            </button>
          </aside>

          <div className="board-wrap">
            <section className="opponent-strip">
              <div>
                <span className="eyebrow">VIRTUAL TARGET</span>
                <strong>想定相手</strong>
              </div>
              <div className="opponent-life">
                <button onClick={() => dealOpponentDamage(-1)} aria-label="想定相手ライフを1増やす">＋</button>
                <span><b>{game.opponentLife}</b> LIFE</span>
                <button onClick={() => dealOpponentDamage(1)} aria-label="想定相手に1ダメージ">−1</button>
                <button onClick={() => dealOpponentDamage(2)} aria-label="想定相手に2ダメージ">−2</button>
              </div>
            </section>

            <section className="game-board">
              <div className="territory-column">
                <span className="zone-title">TERRITORY</span>
                <button
                  className={`territory-card ${game.territory.imageUrl ? "has-image" : ""} ${game.territory.opened ? "opened" : ""} ${game.territory.rested ? "is-rested" : ""}`}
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
              </div>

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
                      selected={selected?.id === card.id}
                      onSelect={() => setSelected({ id: card.id, zone: "field" })}
                      onQuickToggle={() => toggleRest(card.id)}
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
                  <span className={game.energyPlaced ? "used" : "available"}>
                    手札配置 {game.energyPlaced ? "済" : "可"} · 右クリック：レスト切替
                  </span>
                </div>
                <div className="card-grid energy-grid">
                  {game.zones.energy.map((card) => (
                    <CardTile
                      key={card.id}
                      card={card}
                      zone="energy"
                      selected={selected?.id === card.id}
                      onSelect={() => setSelected({ id: card.id, zone: "energy" })}
                      onQuickToggle={() => toggleRest(card.id)}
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
                    selected={selected?.id === card.id}
                    onSelect={() => setSelected({ id: card.id, zone: "hand" })}
                  />
                ))}
                {!game.zones.hand.length && <p className="zone-placeholder">手札はありません</p>}
              </div>
            </DropSurface>
          </div>

          <aside className="right-rail">
            <button className="zone-stack drop-stack" onClick={() => setInspector("drop")}>
              <span>DROP</span>
              <b>{game.zones.drop.length}</b>
              <small>{game.zones.drop.at(-1)?.name ?? "空"}</small>
            </button>
            <button className="zone-stack remove-stack" onClick={() => setInspector("remove")}>
              <span>REMOVE</span>
              <b>{game.zones.remove.length}</b>
              <small>{game.zones.remove.at(-1)?.name ?? "空"}</small>
            </button>
            <button className="log-button" onClick={() => setShowLog(true)}>
              <span>LOG</span>
              <b>{game.log.length}</b>
              <small>{game.log[0] ?? "操作履歴"}</small>
            </button>
            <button className="phase-button" onClick={() => advancePhase()} disabled={game.status === "gameover"}>
              <span>{phaseNames[game.phase]}</span>
              <strong>{nextPhaseLabel}</strong>
              <i>→</i>
            </button>
          </aside>
        </div>
      )}

      {game.status === "mulligan" && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mulligan-title">
          <section className="modal mulligan-modal">
            <span className="eyebrow">OPENING HAND</span>
            <h2 id="mulligan-title">初手を確認</h2>
            <p>引き直しは1ゲームにつき1回。新しい5枚を引いてから、旧手札を山札へ戻してシャッフルします。</p>
            <div className="mulligan-cards">
              {game.zones.hand.map((card) => (
                <CardTile key={card.id} card={card} zone="hand" selected={false} onSelect={() => undefined} />
              ))}
            </div>
            <div className="modal-actions">
              <button className="secondary-button" onClick={() => finalizeOpening(true)}>5枚すべて引き直す</button>
              <button className="primary-button" onClick={() => finalizeOpening(false)}>この手札で開始 <span>→</span></button>
            </div>
          </section>
        </div>
      )}

      {game.revealed && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="trigger-title">
          <section className={`modal trigger-modal ${game.revealed.trigger ?? "normal"}`}>
            <span className="eyebrow">TRIGGER CHECK</span>
            <h2 id="trigger-title">
              {game.revealed.trigger === "buster"
                ? "バスター"
                : game.revealed.trigger === "shot"
                  ? "ショット"
                  : "トリガーなし"}
            </h2>
            <div className="revealed-card">
              {game.revealed.imageUrl && (
                <img className="revealed-art" src={game.revealed.imageUrl} alt="" referrerPolicy="no-referrer" />
              )}
              <span>{cardBadge(game.revealed)}</span>
              <strong>{game.revealed.name}</strong>
              <small>残りのチェック：{game.damageRemaining}</small>
            </div>
            <div className="trigger-actions">
              {game.revealed.trigger === "buster" && (
                <button className="buster-action" onClick={() => resolveTrigger("drop", true)}>
                  ドロップへ → 追加1ダメージ
                </button>
              )}
              {game.revealed.trigger === "shot" && (
                <>
                  <button onClick={() => resolveTrigger("field")}>ショットをプレイ → フィールド</button>
                  <button onClick={() => resolveTrigger("drop")}>解決／プレイしない → ドロップ</button>
                </>
              )}
              {game.revealed.trigger === null && (
                <button onClick={() => resolveTrigger("drop")}>ドロップへ</button>
              )}
              <button className="quiet" onClick={() => resolveTrigger("hand")}>効果処理で手札へ</button>
            </div>
          </section>
        </div>
      )}

      {selectedEntry && game.status === "playing" && (
        <div className="selection-bar" role="toolbar" aria-label={`${selectedEntry.card.name}の操作`}>
          <div className="selection-name">
            <span>{zoneNames[selectedEntry.zone]}</span>
            <strong>{selectedEntry.card.name}</strong>
          </div>
          <div className="selection-actions">
            {selectedEntry.zone === "field" && (
              <>
                <button className="accent" onClick={() => attackWith(selectedEntry.card.id, 1)}>攻撃 HIT 1</button>
                <button className="accent" onClick={() => attackWith(selectedEntry.card.id, 2)}>HIT 2</button>
              </>
            )}
            {(selectedEntry.zone === "field" || selectedEntry.zone === "energy") && (
              <button onClick={() => toggleRest(selectedEntry.card.id)}>{selectedEntry.card.rested ? "スタンド" : "レスト"}</button>
            )}
            {selectedEntry.zone === "field" && (
              <>
                <button onClick={() => adjustCard(selectedEntry.card.id, "damage", 1000)}>D＋1000</button>
                <button onClick={() => adjustCard(selectedEntry.card.id, "damage", -1000)}>D−1000</button>
                <button onClick={() => adjustCard(selectedEntry.card.id, "counters", 1)}>C＋1</button>
                <button onClick={() => adjustCard(selectedEntry.card.id, "counters", -1)}>C−1</button>
              </>
            )}
            {selectedEntry.zone !== "field" && <button onClick={() => moveCard(selectedEntry.card.id, "field")}>フィールド</button>}
            {selectedEntry.zone !== "hand" && <button onClick={() => moveCard(selectedEntry.card.id, "hand")}>手札</button>}
            {selectedEntry.zone !== "energy" && (
              <button
                onClick={() => moveCard(selectedEntry.card.id, "energy")}
                disabled={selectedEntry.zone === "hand" && game.energyPlaced}
                title={game.energyPlaced ? "このターンは手札からエナジーを配置済みです" : ""}
              >
                エナジー
              </button>
            )}
            {selectedEntry.zone !== "drop" && <button onClick={() => moveCard(selectedEntry.card.id, "drop")}>ドロップ</button>}
            {selectedEntry.zone !== "remove" && <button onClick={() => moveCard(selectedEntry.card.id, "remove")}>リムーブ</button>}
            <button onClick={() => moveCard(selectedEntry.card.id, "deck", "top")}>山札上</button>
            <button onClick={() => moveCard(selectedEntry.card.id, "deck", "bottom")}>山札下</button>
          </div>
          <button className="selection-close" onClick={() => setSelected(null)} aria-label="カード操作を閉じる">×</button>
        </div>
      )}

      {inspector && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="inspector-title">
          <section className="modal inspector-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">ZONE INSPECTOR</span>
                <h2 id="inspector-title">{zoneNames[inspector]} <small>{game.zones[inspector].length}枚</small></h2>
              </div>
              <button className="modal-close" onClick={() => { setInspector(null); setInspectSearch(""); }}>×</button>
            </div>
            <input
              className="text-input"
              placeholder="カード名を絞り込み"
              value={inspectSearch}
              onChange={(event) => setInspectSearch(event.target.value)}
              autoFocus
            />
            <p className="inspector-note">山札・ライフは左上が先頭です。カードを選ぶと盤面下部に操作が表示されます。</p>
            <div className="inspector-grid">
              {filteredInspectorCards.map((card, index) => (
                <div className="inspector-item" key={card.id}>
                  <span>{index + 1}</span>
                  <CardTile
                    card={card}
                    zone={inspector}
                    selected={selected?.id === card.id}
                    onSelect={() => {
                      setSelected({ id: card.id, zone: inspector });
                      setInspector(null);
                      setInspectSearch("");
                    }}
                  />
                </div>
              ))}
              {!filteredInspectorCards.length && <p className="zone-placeholder">カードがありません</p>}
            </div>
          </section>
        </div>
      )}

      {showRules && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rules-title">
          <section className="modal rules-modal">
            <div className="modal-heading">
              <div><span className="eyebrow">RULE QUICK GUIDE</span><h2 id="rules-title">一人回しの基準</h2></div>
              <button className="modal-close" onClick={() => setShowRules(false)}>×</button>
            </div>
            <div className="rule-grid">
              <article><b>SETUP</b><h3>5 → 10 → 2</h3><p>初手5枚と任意の引き直しを確定してから、山札上10枚をライフ、続く2枚をエナジーに置きます。</p></article>
              <article><b>TURN</b><h3>Stand → Draw → Main → Attack → End</h3><p>先攻の第1ターンだけ通常ドローを行いません。手札からのエナジー配置は原則ターン1回です。</p></article>
              <article><b>ATTACK</b><h3>スタンド状態から宣言</h3><p>アタックするユニットをレストし、プレイヤーまたは相手のレストユニットを目標にします。</p></article>
              <article><b>DAMAGE</b><h3>ライフ先頭を公開</h3><p>トリガーなしはドロップ、バスターは追加1ダメージ、ショットはコストを払わずプレイできます。</p></article>
              <article><b>END</b><h3>ダメージ0・手札上限5</h3><p>ユニットのダメージとターン中効果を消し、手札が上限を超える場合は超過分を捨てます。</p></article>
              <article><b>NOTICE</b><h3>自由操作型</h3><p>個別カードの効果・構築能力・特殊キーワードは自動判定しません。カード本文に従って各ゾーンを操作してください。</p></article>
            </div>
            <a className="official-link" href="https://tcg.build-divide.com/official/rules" target="_blank" rel="noreferrer">
              公式総合ルール Ver.6.8.0 を確認 ↗
            </a>
          </section>
        </div>
      )}

      {showLog && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="log-title">
          <section className="modal log-modal">
            <div className="modal-heading">
              <div><span className="eyebrow">ACTION LOG</span><h2 id="log-title">操作履歴</h2></div>
              <button className="modal-close" onClick={() => setShowLog(false)}>×</button>
            </div>
            <ol className="log-list">
              {game.log.map((entry, index) => <li key={`${entry}-${index}`}><span>{game.log.length - index}</span>{entry}</li>)}
            </ol>
          </section>
        </div>
      )}

      {endWarning && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="end-title">
          <section className="modal compact-modal">
            <span className="eyebrow">END PHASE CHECK</span>
            <h2 id="end-title">手札が上限を超えています</h2>
            <p>現在{game.zones.hand.length}枚。通常の上限5枚まで、手札を選択してドロップしてください。カード効果で上限が変わっている場合はそのまま続行できます。</p>
            <div className="modal-actions">
              <button className="secondary-button" onClick={() => setEndWarning(false)}>盤面に戻る</button>
              <button className="primary-button" onClick={() => advancePhase(true)}>このまま次ターン</button>
            </div>
          </section>
        </div>
      )}

      {game.status === "gameover" && (
        <div className="gameover-banner" role="status">
          <div><span>GAME CHECK</span><strong>敗北条件に到達しました</strong></div>
          <button onClick={undo}>直前に戻す</button>
          <button onClick={resetGame}>新しいゲーム</button>
        </div>
      )}
    </main>
  );
}
