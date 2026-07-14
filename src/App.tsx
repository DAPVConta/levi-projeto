/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Database,
  BarChart2,
  FileText,
  Sliders,
  Layers,
  Pause,
  Clock,
  AlertTriangle,
  Info,
  Monitor,
  Activity,
  Play,
  LayoutList,
  ChevronDown,
  RefreshCw,
  Sun,
  Moon,
  UploadCloud,
  CheckCircle2,
  XCircle,
  Loader2,
  PictureInPicture2,
  Target,
  RotateCcw
} from 'lucide-react';
import { motion } from 'motion/react';

// Representa um card (work item) vindo do board do Azure DevOps
interface Card {
  id: number;
  title: string;
  state: string;
  type: string;
}

// Chave e utilitários de persistência local dos tempos por card
const STORAGE_KEY = 'sieg-effort:timesByCard';

// Chave de persistência do tema (claro/escuro)
const THEME_KEY = 'sieg-effort:theme';

// Intervalo de atualização automática da lista de cards (ms)
const CARDS_REFRESH_INTERVAL = 60000;

// Definição das cinco categorias visíveis (cards do grid)
interface Category {
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bgClass: string;
  activeClass: string;
  textClass: string;
  borderClass: string;
  glowClass: string;
}

const CATEGORIES: Category[] = [
  {
    name: "Backend",
    icon: Database,
    color: "blue",
    bgClass: "bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:border-blue-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-blue-500",
    activeClass: "bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-200 ring-4 ring-blue-500/15 dark:shadow-blue-900/30",
    textClass: "text-blue-600",
    borderClass: "border-blue-200",
    glowClass: "shadow-blue-500/10",
  },
  {
    name: "Análise",
    icon: BarChart2,
    color: "blue",
    bgClass: "bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:border-blue-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-blue-500",
    activeClass: "bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-200 ring-4 ring-blue-500/15 dark:shadow-blue-900/30",
    textClass: "text-blue-600",
    borderClass: "border-blue-200",
    glowClass: "shadow-blue-500/10",
  },
  {
    name: "Documentação",
    icon: FileText,
    color: "blue",
    bgClass: "bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:border-blue-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-blue-500",
    activeClass: "bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-200 ring-4 ring-blue-500/15 dark:shadow-blue-900/30",
    textClass: "text-blue-600",
    borderClass: "border-blue-200",
    glowClass: "shadow-blue-500/10",
  },
  {
    name: "Frontend",
    icon: Sliders,
    color: "blue",
    bgClass: "bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:border-blue-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-blue-500",
    activeClass: "bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-200 ring-4 ring-blue-500/15 dark:shadow-blue-900/30",
    textClass: "text-blue-600",
    borderClass: "border-blue-200",
    glowClass: "shadow-blue-500/10",
  },
  {
    name: "Outros",
    icon: Layers,
    color: "blue",
    bgClass: "bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:border-blue-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-blue-500",
    activeClass: "bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-200 ring-4 ring-blue-500/15 dark:shadow-blue-900/30",
    textClass: "text-blue-600",
    borderClass: "border-blue-200",
    glowClass: "shadow-blue-500/10",
  },
];

// Slots de tempo por card. Os 4 primeiros correspondem às 4 primeiras categorias;
// os 4 últimos são as sub-atividades de "Outros". taskTag = tag da task no Azure (ou null).
interface AreaSlot {
  key: string;
  label: string;
  taskTag: string | null;
}

const AREA_SLOTS: AreaSlot[] = [
  { key: 'backend', label: 'Backend', taskTag: 'BACK-END' },
  { key: 'analise', label: 'Análise', taskTag: 'ANÁLISE' },
  { key: 'documentacao', label: 'Documentação', taskTag: 'DOC' },
  { key: 'frontend', label: 'Frontend', taskTag: 'FRONT-END' },
  { key: 'pr', label: 'PR', taskTag: 'PR' },
  { key: 'ajuda', label: 'Ajuda', taskTag: null },
  { key: 'reuniao', label: 'Reunião', taskTag: null },
  { key: 'outro', label: 'Outro', taskTag: null },
];

// Índices dos slots que pertencem à categoria "Outros" (sub-atividades)
const OUTROS_SUB_INDICES = [4, 5, 6, 7];
const DEFAULT_OUTROS_SUB = 4; // PR
const OUTROS_CARD_INDEX = CATEGORIES.length - 1;

// Metas diárias (horas/dia) usadas na barra de progresso do tempo total
interface Goal {
  key: string;
  label: string;
  hours: number;
}
const GOALS: Goal[] = [
  { key: 'aprendiz', label: 'Jovem Aprendiz', hours: 3 },
  { key: 'estagiario', label: 'Estagiário', hours: 5 },
  { key: 'dev', label: 'Desenvolvedor / Analista', hours: 7 },
];
const GOAL_KEY = 'sieg-effort:goal';
const DEFAULT_GOAL = 'dev';

// Carrega a meta salva (ou usa o padrão)
const loadGoal = (): string => {
  try {
    const saved = localStorage.getItem(GOAL_KEY);
    if (saved && GOALS.some((g) => g.key === saved)) return saved;
  } catch {
    // Ignora falhas de leitura
  }
  return DEFAULT_GOAL;
};

// Cria um vetor zerado de tempos (um por slot)
const emptyTimes = (): number[] => AREA_SLOTS.map(() => 0);

// Converte milissegundos em horas decimais arredondadas ao múltiplo de 15 min (0,25 em 0,25).
// Ex.: 15min→0,25 · 30min→0,5 · 45min→0,75 · 1h30→1,5 · 2h15→2,25
const msToHours = (ms: number): number => Math.round((ms / 3600000) * 4) / 4;

// Carrega do localStorage os tempos acumulados por card, validando o formato
const loadTimesByCard = (): Record<number, number[]> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<number, number[]> = {};
    for (const key of Object.keys(parsed)) {
      const value = parsed[key];
      if (Array.isArray(value) && value.length === AREA_SLOTS.length) {
        // Normaliza para números finitos e não-negativos
        result[Number(key)] = value.map((n: unknown) =>
          typeof n === 'number' && isFinite(n) && n >= 0 ? n : 0,
        );
      }
    }
    return result;
  } catch {
    return {};
  }
};

// Descobre o tema inicial: preferência salva, ou o esquema do sistema, ou claro
const loadTheme = (): 'light' | 'dark' => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignora falhas de leitura
  }
  return 'light';
};

// Resultado da exportação para o Azure
interface ExportResultEntry {
  tag: string;
  hours: number;
  status: 'updated' | 'task_not_found' | 'error';
  taskId?: number;
  taskTitle?: string;
  message?: string;
}
interface ExportResponse {
  card: { id: number; title: string };
  results: ExportResultEntry[];
}
interface ExportState {
  ok: boolean;
  data?: ExportResponse;
  message?: string;
}

export default function App() {
  // Tema atual da interface (claro/escuro)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());

  // Meta diária selecionada (chave)
  const [goalKey, setGoalKey] = useState<string>(() => loadGoal());

  // Tempos acumulados (ms) de cada slot, agrupados por id do card
  const [timesByCard, setTimesByCard] = useState<Record<number, number[]>>(() => loadTimesByCard());

  // Card atualmente selecionado no dropdown
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);

  // Guarda o objeto do card selecionado para exibi-lo mesmo se ele sair da lista no refresh
  const [selectedCardObj, setSelectedCardObj] = useState<Card | null>(null);

  // Lista de cards do board (Azure DevOps)
  const [cards, setCards] = useState<Card[]>([]);
  const [cardsLoading, setCardsLoading] = useState<boolean>(true);
  const [cardsError, setCardsError] = useState<string | null>(null);

  // Índice do slot que está atualmente ativo (contando tempo). Se null, todos pausados.
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);

  // Sub-atividade de "Outros" atualmente selecionada (índice de slot 4..7)
  const [outrosSubIndex, setOutrosSubIndex] = useState<number>(DEFAULT_OUTROS_SUB);

  // Timestamp (Date.now()) do início da contagem da atividade ativa
  const [activeStartTime, setActiveStartTime] = useState<number | null>(null);

  // Data atualizada continuamente para simular a contagem em tempo real
  const [currentTime, setCurrentTime] = useState<number>(Date.now());

  // Estado para controlar a exibição do diálogo de confirmação de pausa
  const [isConfirmingPause, setIsConfirmingPause] = useState<boolean>(false);

  // Estado para controlar a exibição do diálogo de confirmação de reinício geral
  const [isConfirmingReset, setIsConfirmingReset] = useState<boolean>(false);

  // Estados da exportação para o Azure
  const [isConfirmingExport, setIsConfirmingExport] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSnapshot, setExportSnapshot] = useState<number[] | null>(null);
  const [exportResult, setExportResult] = useState<ExportState | null>(null);

  // Picture-in-Picture (janela flutuante do cronômetro)
  const pipWindowRef = useRef<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipSupported = typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  // Aplica a classe .dark no elemento raiz e persiste a preferência de tema
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignora falhas de escrita
    }
  }, [theme]);

  // Alterna entre claro e escuro
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Persiste a meta escolhida
  useEffect(() => {
    try {
      localStorage.setItem(GOAL_KEY, goalKey);
    } catch {
      // Ignora falhas de escrita
    }
  }, [goalKey]);

  // Abre a janela flutuante (Picture-in-Picture) do cronômetro
  const openPiP = async () => {
    if (!pipSupported) return;
    // Se já estiver aberta, apenas foca
    if (pipWindowRef.current) {
      pipWindowRef.current.focus();
      return;
    }
    try {
      const pipWindow: Window = await (window as any).documentPictureInPicture.requestWindow({
        width: 300,
        height: 172,
      });
      pipWindowRef.current = pipWindow;
      pipWindow.document.body.style.margin = '0';
      pipWindow.document.body.style.background = 'transparent';
      pipWindow.document.body.style.overflow = 'hidden';

      const container = pipWindow.document.createElement('div');
      pipWindow.document.body.append(container);
      setPipContainer(container);

      // Quando a janela é fechada (pelo usuário ou pelo sistema), limpa o estado
      pipWindow.addEventListener('pagehide', () => {
        setPipContainer(null);
        pipWindowRef.current = null;
      });
    } catch {
      // Usuário cancelou ou o navegador não permitiu abrir a janela
    }
  };

  // Fecha a janela flutuante
  const closePiP = () => {
    if (pipWindowRef.current) pipWindowRef.current.close();
  };

  // Garante que a janela flutuante seja fechada ao desmontar o componente
  useEffect(() => {
    return () => {
      if (pipWindowRef.current) pipWindowRef.current.close();
    };
  }, []);

  // Persiste os tempos por card sempre que mudarem
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(timesByCard));
    } catch {
      // Ignora falhas de escrita no localStorage (ex.: modo privado / cota cheia)
    }
  }, [timesByCard]);

  // Busca a lista de cards do board e atualiza automaticamente em intervalo fixo
  useEffect(() => {
    let cancelled = false;

    const loadCards = async () => {
      try {
        const res = await fetch('/api/cards');
        if (!res.ok) {
          let message = `Falha ao carregar cards (HTTP ${res.status})`;
          try {
            const body = await res.json();
            if (body && body.error) message = body.error;
          } catch {
            // resposta sem corpo JSON
          }
          throw new Error(message);
        }
        const data: Card[] = await res.json();
        if (cancelled) return;
        setCards(Array.isArray(data) ? data : []);
        setCardsError(null);
      } catch (e) {
        if (!cancelled) {
          setCardsError(e instanceof Error ? e.message : 'Erro ao carregar cards');
        }
      } finally {
        if (!cancelled) setCardsLoading(false);
      }
    };

    loadCards();
    const interval = setInterval(loadCards, CARDS_REFRESH_INTERVAL);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Efeito responsável por atualizar a hora corrente enquanto houver um cronômetro ativo
  useEffect(() => {
    if (activeSlotIndex === null) return;

    // Atualiza a cada 100ms para garantir alta precisão e fluidez no render
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 100);

    return () => clearInterval(interval);
  }, [activeSlotIndex]);

  // Ao fechar/recarregar a aba, garante que o tempo em andamento seja preservado
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (activeSlotIndex === null || activeStartTime === null || selectedCardId === null) return;
      try {
        const now = Date.now();
        const map = { ...timesByCard };
        const base = map[selectedCardId] ? [...map[selectedCardId]] : emptyTimes();
        base[activeSlotIndex] += now - activeStartTime;
        map[selectedCardId] = base;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
      } catch {
        // Ignora falhas de escrita
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeSlotIndex, activeStartTime, selectedCardId, timesByCard]);

  // Lista exibida no dropdown: inclui o card selecionado mesmo que ele tenha saído da consulta
  const displayCards = useMemo<Card[]>(() => {
    if (selectedCardObj && !cards.some((c) => c.id === selectedCardObj.id)) {
      return [selectedCardObj, ...cards];
    }
    return cards;
  }, [cards, selectedCardObj]);

  // Função utilitária para converter milissegundos no formato elegante HH:mm:ss
  const formatTime = (totalMs: number): string => {
    const totalSeconds = Math.floor(totalMs / 1000);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    const pad = (num: number) => String(num).padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  };

  // Retorna os tempos acumulados do card informado (ou um vetor zerado)
  const getCardTimes = (cardId: number): number[] => timesByCard[cardId] ?? emptyTimes();

  // Aplica o tempo em andamento da atividade ativa ao slot correto, retornando um novo mapa
  const commitActiveInto = (
    map: Record<number, number[]>,
    now: number,
  ): Record<number, number[]> => {
    if (activeSlotIndex === null || activeStartTime === null || selectedCardId === null) {
      return map;
    }
    const base = map[selectedCardId] ? [...map[selectedCardId]] : emptyTimes();
    base[activeSlotIndex] += now - activeStartTime;
    return { ...map, [selectedCardId]: base };
  };

  // Calcula o tempo acumulado de um slot específico em tempo real (card selecionado)
  const getIndividualTime = (slotIndex: number): number => {
    if (selectedCardId === null) return 0;
    let elapsed = getCardTimes(selectedCardId)[slotIndex];
    if (activeSlotIndex === slotIndex && activeStartTime !== null) {
      elapsed += (currentTime - activeStartTime);
    }
    return elapsed;
  };

  // Calcula a soma de todos os tempos acumulados de todos os cards (totalizador global)
  const getTotalTime = (): number => {
    let total = 0;
    for (const key of Object.keys(timesByCard)) {
      total += timesByCard[Number(key)].reduce((acc, curr) => acc + curr, 0);
    }
    // Soma o tempo em andamento (ainda não consolidado no mapa)
    if (activeSlotIndex !== null && activeStartTime !== null) {
      total += (currentTime - activeStartTime);
    }
    return total;
  };

  // Troca o card selecionado, pausando (consolidando) o cronômetro ativo do card anterior
  const handleSelectCard = (card: Card) => {
    if (card.id === selectedCardId) return;
    const now = Date.now();

    // Consolida o tempo em andamento no card que está sendo deixado e pausa
    setTimesByCard((prev) => commitActiveInto(prev, now));
    setActiveSlotIndex(null);
    setActiveStartTime(null);

    // Garante que exista uma entrada de tempos para o novo card
    setTimesByCard((prev) => (prev[card.id] ? prev : { ...prev, [card.id]: emptyTimes() }));
    setSelectedCardId(card.id);
    setSelectedCardObj(card);
  };

  // Inicia (ativa) um slot específico, pausando o anterior
  const handleSlotClick = (slotIndex: number) => {
    // Só é possível cronometrar com um card selecionado
    if (selectedCardId === null) return;

    // Se o slot clicado já está rodando, nada precisa ser feito
    if (activeSlotIndex === slotIndex) return;

    const now = Date.now();

    // Consolida o tempo do slot anterior (se houver) antes de trocar
    setTimesByCard((prev) => commitActiveInto(prev, now));
    setActiveSlotIndex(slotIndex);
    setActiveStartTime(now);
    setCurrentTime(now);
  };

  // Troca a sub-atividade de "Outros". Se uma sub-atividade estava rodando, pausa (mesmo
  // comportamento de trocar de cronômetro: cada uma preserva seu estado).
  const handleOutrosSubChange = (newSubIndex: number) => {
    if (
      activeSlotIndex !== null &&
      OUTROS_SUB_INDICES.includes(activeSlotIndex) &&
      activeSlotIndex !== newSubIndex
    ) {
      const now = Date.now();
      setTimesByCard((prev) => commitActiveInto(prev, now));
      setActiveSlotIndex(null);
      setActiveStartTime(null);
    }
    setOutrosSubIndex(newSubIndex);
  };

  // Dispara o diálogo de confirmação para pausar o cronômetro ativo
  const handlePauseClick = () => {
    if (activeSlotIndex === null) return;
    setIsConfirmingPause(true);
  };

  // Confirma a pausa da atividade ativa
  const confirmPause = () => {
    const now = Date.now();
    setTimesByCard((prev) => commitActiveInto(prev, now));
    setActiveSlotIndex(null);
    setActiveStartTime(null);
    setIsConfirmingPause(false);
  };

  // Cancela a ação de pausa e mantém o cronômetro ativo rodando
  const cancelPause = () => {
    setIsConfirmingPause(false);
  };

  // Abre/cancela o diálogo de reinício geral
  const handleResetClick = () => setIsConfirmingReset(true);
  const cancelReset = () => setIsConfirmingReset(false);

  // Zera o cronômetro geral: limpa todos os tempos de todos os cards e pausa
  const confirmReset = () => {
    setTimesByCard({});
    setActiveSlotIndex(null);
    setActiveStartTime(null);
    setIsConfirmingReset(false);
  };

  // Abre o diálogo de confirmação de exportação, tirando uma "foto" dos tempos atuais
  const handleExportClick = () => {
    if (selectedCardId === null) return;
    const snapshot = AREA_SLOTS.map((_, i) => getIndividualTime(i));
    setExportSnapshot(snapshot);
    setExportResult(null);
    setIsConfirmingExport(true);
  };

  // Fecha o diálogo de exportação e limpa seu estado
  const closeExport = () => {
    setIsConfirmingExport(false);
    setExportResult(null);
    setExportSnapshot(null);
  };

  // Executa a exportação: envia as horas de cada task ao backend
  const confirmExport = async () => {
    if (selectedCardId === null || exportSnapshot === null) return;

    const hoursByTag: Record<string, number> = {};
    AREA_SLOTS.forEach((slot, i) => {
      if (!slot.taskTag) return;
      const hours = msToHours(exportSnapshot[i]);
      if (hours > 0) hoursByTag[slot.taskTag] = hours;
    });

    setIsExporting(true);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId: selectedCardId, hoursByTag }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Falha na exportação (HTTP ${res.status})`);
      }
      setExportResult({ ok: true, data });
    } catch (e) {
      setExportResult({ ok: false, message: e instanceof Error ? e.message : 'Erro ao exportar' });
    } finally {
      setIsExporting(false);
    }
  };

  // Sub-atividades de "Outros" que possuem tempo mas não têm task (aviso de lançamento manual)
  const manualWarnings = useMemo(() => {
    if (exportSnapshot === null) return [] as { label: string; ms: number }[];
    return AREA_SLOTS.map((slot, i) => ({ slot, ms: exportSnapshot[i] }))
      .filter(({ slot, ms }) => slot.taskTag === null && ms > 0)
      .map(({ slot, ms }) => ({ label: slot.label, ms }));
  }, [exportSnapshot]);

  // Tags que serão efetivamente enviadas (tempo > 0)
  const exportRows = useMemo(() => {
    if (exportSnapshot === null) return [] as { label: string; tag: string; ms: number; hours: number }[];
    return AREA_SLOTS.map((slot, i) => ({ slot, ms: exportSnapshot[i] }))
      .filter(({ slot, ms }) => slot.taskTag !== null && msToHours(ms) > 0)
      .map(({ slot, ms }) => ({
        label: slot.label,
        tag: slot.taskTag as string,
        ms,
        hours: msToHours(ms),
      }));
  }, [exportSnapshot]);

  const outrosSub = AREA_SLOTS[outrosSubIndex];

  // Valores exibidos na janela flutuante (PiP), refletindo o estado dos cronômetros
  const pipLabel = activeSlotIndex !== null ? AREA_SLOTS[activeSlotIndex].label : 'Pausado';
  const pipBig =
    activeSlotIndex !== null
      ? formatTime(getIndividualTime(activeSlotIndex))
      : formatTime(getTotalTime());
  const pipSubtitle =
    activeSlotIndex !== null ? `Total ${formatTime(getTotalTime())}` : 'Tempo total acumulado';

  // Progresso da meta diária vs. tempo total acumulado
  const goal = GOALS.find((g) => g.key === goalKey) ?? GOALS[0];
  const goalMs = goal.hours * 3600000;
  const totalMs = getTotalTime();
  const goalPercent = goalMs > 0 ? (totalMs / goalMs) * 100 : 0;
  const goalReached = totalMs >= goalMs;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 md:p-8 font-sans antialiased text-slate-800 dark:text-slate-200 transition-colors">
      {/* Container Principal Simulando um Aplicativo Desktop de Alta Fidelidade */}
      <div
        id="desktop-window-container"
        className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col min-h-[600px] transition-all"
      >
        {/* Barra de Título da Janela Desktop */}
        <div className="bg-blue-950 px-6 py-4 flex items-center justify-between border-b border-blue-900 select-none">
          {/* Botões de controle simulados (estilo macOS) */}
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full bg-rose-500 hover:opacity-85 transition-opacity cursor-not-allowed block"></span>
            <span className="w-3.5 h-3.5 rounded-full bg-amber-500 hover:opacity-85 transition-opacity cursor-not-allowed block"></span>
            <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 hover:opacity-85 transition-opacity cursor-not-allowed block"></span>
          </div>

          {/* Título Centralizado do App */}
          <div className="flex items-center gap-2 text-white font-medium tracking-wide">
            <Clock className="w-4 h-4 text-blue-400" />
            <span className="text-sm font-bold tracking-wider">Sieg Effort</span>
          </div>

          {/* Controles à direita: alternância de tema e status geral */}
          <div className="flex items-center gap-2">
            {/* Botão de troca de tema (claro/escuro) */}
            <button
              id="btn-theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-900/50 border border-blue-800/40 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Status Geral do Monitor */}
            {activeSlotIndex !== null ? (
              <div className="flex items-center gap-1.5 bg-blue-500/15 border border-blue-500/25 rounded-full py-1 px-3 text-blue-300 text-xs font-semibold">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                </span>
                <span>Ativo: {AREA_SLOTS[activeSlotIndex].label}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-blue-900/30 border border-blue-800/40 rounded-full py-1 px-3 text-blue-200 text-xs font-medium">
                <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                <span>Pausado</span>
              </div>
            )}
          </div>
        </div>

        {/* Corpo Principal da Janela */}
        <div className="flex-1 p-6 md:p-8 flex flex-col justify-between gap-8 bg-slate-50/50 dark:bg-slate-900/50">

          {/* Seção Informativa de Contexto */}
          <div className="bg-white dark:bg-slate-800/50 border border-blue-100/50 dark:border-slate-700 rounded-xl p-4 shadow-sm flex items-start gap-3">
            <div className="p-2 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">Sieg Effort - Monitor de Produtividade</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Acompanhe o tempo de suas atividades de desenvolvimento com precisão. Clique no botão de qualquer módulo para iniciar.
                Apenas um cronômetro roda por vez, pausando automaticamente o anterior. O tempo total é atualizado em tempo real.
              </p>
            </div>
          </div>

          {/* Seletor de Card do Board (Azure DevOps) */}
          <div className="bg-white dark:bg-slate-800/50 border border-blue-100/50 dark:border-slate-700 rounded-xl p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
                  <LayoutList className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">Card do Board</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Time_CHARLIE — estados "Fazendo" e "Commit realizado"
                  </p>
                </div>
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 shrink-0 pt-1">
                {cardsLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Carregando...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 opacity-50" />
                    <span>Atualiza automaticamente</span>
                  </>
                )}
              </div>
            </div>

            <div className="relative">
              <select
                id="card-selector"
                value={selectedCardId ?? ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  const card = displayCards.find((c) => c.id === id);
                  if (card) handleSelectCard(card);
                }}
                disabled={displayCards.length === 0}
                className="w-full appearance-none bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl py-2.5 pl-3.5 pr-10 text-sm text-slate-700 dark:text-slate-200 font-medium cursor-pointer hover:border-blue-300 dark:hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="" disabled>
                  {displayCards.length === 0 ? 'Nenhum card disponível' : 'Selecione um card...'}
                </option>
                {displayCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    #{card.id} — {card.title} [{card.state}]
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {cardsError && (
              <p className="text-xs text-rose-500 dark:text-rose-400 mt-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{cardsError}</span>
              </p>
            )}
            {!cardsError && !cardsLoading && selectedCardId === null && displayCards.length > 0 && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-2 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Selecione um card para iniciar a contagem das áreas.</span>
              </p>
            )}
          </div>

          {/* Layout Principal com as 5 Atividades */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 md:gap-5">
            {CATEGORIES.map((category, index) => {
              const isOutros = index === OUTROS_CARD_INDEX;
              const slotIndex = isOutros ? outrosSubIndex : index;
              const isActive = activeSlotIndex === slotIndex;
              const currentVal = getIndividualTime(slotIndex);
              const formattedVal = formatTime(currentVal);
              const IconComp = category.icon;

              return (
                <div
                  key={category.name}
                  className={`bg-white dark:bg-slate-800/50 rounded-xl p-4 border transition-all duration-300 flex flex-col items-center justify-between shadow-sm hover:shadow-md ${
                    isActive
                      ? `border-${category.color}-300 ring-2 ring-${category.color}-500/10 ${category.glowClass}`
                      : 'border-slate-100 dark:border-slate-700'
                  }`}
                >
                  {/* Botão de Ativação da Categoria */}
                  <button
                    id={`btn-activity-${category.name.toLowerCase()}`}
                    onClick={() => handleSlotClick(slotIndex)}
                    disabled={selectedCardId === null}
                    className={`w-full py-5 px-3 rounded-xl font-semibold flex flex-col items-center justify-center gap-3 transition-all duration-200 border ${
                      selectedCardId === null ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      isActive
                        ? category.activeClass
                        : category.bgClass
                    }`}
                  >
                    {/* Animação suave para o ícone ativo */}
                    <motion.div
                      animate={isActive ? { scale: [1, 1.12, 1], rotate: [0, 5, -5, 0] } : {}}
                      transition={isActive ? { repeat: Infinity, duration: 2.5, repeatType: "reverse" } : {}}
                      className="shrink-0"
                    >
                      <IconComp className="w-7 h-7" />
                    </motion.div>

                    <span className="text-xs tracking-wide uppercase text-center mt-1">
                      {category.name}
                    </span>

                    {/* Pequena tag indicando estado */}
                    {isActive ? (
                      <span className="text-[10px] bg-white/25 text-white font-medium px-2 py-0.5 rounded-full tracking-wide">
                        Ativo
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium tracking-wide">
                        Aguardando
                      </span>
                    )}
                  </button>

                  {/* Sub-seletor exclusivo da categoria "Outros" */}
                  {isOutros && (
                    <div className="relative w-full mt-3">
                      <select
                        id="outros-sub-selector"
                        value={outrosSubIndex}
                        onChange={(e) => handleOutrosSubChange(Number(e.target.value))}
                        disabled={selectedCardId === null}
                        className="w-full appearance-none bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg py-1.5 pl-2.5 pr-7 text-xs text-slate-700 dark:text-slate-200 font-medium cursor-pointer hover:border-blue-300 dark:hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {OUTROS_SUB_INDICES.map((i) => (
                          <option key={AREA_SLOTS[i].key} value={i}>
                            {AREA_SLOTS[i].label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  )}

                  {/* Cronômetro Individual */}
                  <div
                    id={`timer-activity-${category.name.toLowerCase()}`}
                    className={`w-full text-center mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 font-mono text-xl tracking-wider font-semibold py-1.5 px-2 rounded-lg transition-colors duration-300 flex items-center justify-center gap-1.5 ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 font-bold'
                        : "bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    <Clock className={`w-3.5 h-3.5 ${isActive ? 'animate-pulse' : 'opacity-40'}`} />

                    {/* Formatação elegante com animação nos colons no estado ativo */}
                    <span>
                      {formattedVal.split(':')[0]}
                      <span className={isActive ? "animate-pulse opacity-75" : ""}>:</span>
                      {formattedVal.split(':')[1]}
                      <span className={isActive ? "animate-pulse opacity-75" : ""}>:</span>
                      {formattedVal.split(':')[2]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Área de Controle Central - Pausar e Exportar */}
          <div className="flex flex-col items-center justify-center pt-2 gap-3">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                id="btn-pause-all"
                onClick={handlePauseClick}
                disabled={activeSlotIndex === null}
                className={`flex items-center gap-2.5 px-6 py-3.5 rounded-xl font-medium tracking-wide text-sm transition-all duration-200 border cursor-pointer ${
                  activeSlotIndex !== null
                    ? "bg-blue-600 border-blue-700 text-white hover:bg-blue-700 shadow-md hover:-translate-y-0.5 active:translate-y-0"
                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                }`}
              >
                <Pause className="w-4 h-4 shrink-0" />
                <span>Pausar Cronômetro Ativo</span>
              </button>

              <button
                id="btn-export-azure"
                onClick={handleExportClick}
                disabled={selectedCardId === null}
                className={`flex items-center gap-2.5 px-6 py-3.5 rounded-xl font-medium tracking-wide text-sm transition-all duration-200 border ${
                  selectedCardId !== null
                    ? "bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700 shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                }`}
              >
                <UploadCloud className="w-4 h-4 shrink-0" />
                <span>Exportar para o Azure</span>
              </button>

              <button
                id="btn-pip"
                onClick={pipContainer ? closePiP : openPiP}
                disabled={!pipSupported}
                title={pipSupported ? '' : 'Seu navegador não suporta Picture-in-Picture'}
                className={`flex items-center gap-2.5 px-6 py-3.5 rounded-xl font-medium tracking-wide text-sm transition-all duration-200 border ${
                  !pipSupported
                    ? "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                    : pipContainer
                      ? "bg-blue-50 dark:bg-blue-500/10 border-blue-300 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer"
                      : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 shadow-sm hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                }`}
              >
                <PictureInPicture2 className="w-4 h-4 shrink-0" />
                <span>{pipContainer ? 'Fechar janela flutuante' : 'Janela flutuante (PiP)'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center select-none">
              A pausa e a exportação solicitam confirmação antes de executar.
            </p>
          </div>

          {/* Meta Diária — pílula compacta (seletor + barra + %); tempo exato no tooltip */}
          <div
            className="w-full max-w-md mx-auto flex items-center gap-3 bg-white/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-700/60 rounded-full pl-3 pr-4 py-1.5 shadow-sm"
            title={`Meta: ${formatTime(totalMs)} / ${formatTime(goalMs)}`}
          >
            {/* Seletor da meta */}
            <div className="relative shrink-0 flex items-center">
              <Target className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 pointer-events-none" />
              <select
                id="goal-selector"
                value={goalKey}
                onChange={(e) => setGoalKey(e.target.value)}
                aria-label="Meta diária"
                className="appearance-none bg-transparent border-0 pl-1.5 pr-4 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer focus:outline-none"
              >
                {GOALS.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label} ({g.hours}h)
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 dark:text-slate-500 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Barra de progresso: tempo total vs. meta */}
            <div className="flex-1 min-w-0 h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${goalReached ? 'bg-emerald-500' : 'bg-blue-600 dark:bg-blue-500'}`}
                style={{ width: `${Math.min(100, goalPercent)}%` }}
              />
            </div>

            {/* Percentual / meta atingida */}
            <span className={`text-xs font-bold shrink-0 tabular-nums ${goalReached ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}`}>
              {goalReached ? '✓' : `${Math.round(goalPercent)}%`}
            </span>
          </div>

          {/* Painel Inferior do Cronômetro Totalizador */}
          <div
            id="total-timer-card"
            className="bg-blue-950 text-white rounded-2xl p-6 md:p-8 shadow-xl relative overflow-hidden mt-2 select-none border border-blue-900"
          >
            {/* Decoração sutil de grade geométrica */}
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]"></div>

            {/* Botão discreto para reiniciar o cronômetro geral (canto superior direito) */}
            <button
              id="btn-reset-total"
              onClick={handleResetClick}
              title="Reiniciar cronômetro geral"
              aria-label="Reiniciar cronômetro geral"
              className="absolute top-3 right-3 z-20 p-1.5 rounded-lg text-blue-300/30 hover:text-blue-100 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <div className="relative z-10 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] md:text-xs tracking-[0.25em] uppercase text-blue-300 font-bold mb-3 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-400 animate-spin-slow" style={{ animationDuration: '8s' }} />
                TEMPO TOTAL ACUMULADO
              </span>

              {/* Display Gigante */}
              <div
                id="total-timer-display"
                className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-widest font-mono text-white flex items-center justify-center gap-1 drop-shadow"
              >
                {formatTime(getTotalTime()).split(':')[0]}
                <span className={activeSlotIndex !== null ? "animate-pulse text-blue-400" : "text-blue-900/40"}>:</span>
                {formatTime(getTotalTime()).split(':')[1]}
                <span className={activeSlotIndex !== null ? "animate-pulse text-blue-400" : "text-blue-900/40"}>:</span>
                {formatTime(getTotalTime()).split(':')[2]}
              </div>

              {/* Descrição em rodapé do totalizador */}
              <div className="mt-4 flex items-center gap-1.5 text-xs text-blue-200 max-w-md bg-blue-900/40 border border-blue-800/50 px-4 py-1.5 rounded-full">
                <Info className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                <span>Soma acumulada de todos os cronômetros individuais</span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Diálogo de Confirmação Customizado para Pausa */}
      {isConfirmingPause && (
          <div
            key="pause-modal"
            id="pause-confirmation-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              onClick={cancelPause}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            />

            <div className="relative bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-700 z-10 flex flex-col gap-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/30 text-amber-500">
                <AlertTriangle className="h-6 w-6" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Confirmar Pausa</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                  Você deseja pausar a contagem da atividade ativa{" "}
                  <strong className="text-slate-800 dark:text-slate-200">
                    "{activeSlotIndex !== null ? AREA_SLOTS[activeSlotIndex].label : ""}"
                  </strong>
                  ? O tempo acumulado até aqui será integralmente preservado.
                </p>
              </div>

              <div className="flex gap-3 mt-1">
                <button
                  id="btn-cancel-pause"
                  onClick={cancelPause}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-sm transition-all cursor-pointer"
                >
                  Não, Continuar
                </button>
                <button
                  id="btn-confirm-pause"
                  onClick={confirmPause}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-amber-600 text-white hover:bg-amber-700 font-semibold text-sm shadow-md shadow-amber-100 dark:shadow-amber-900/30 transition-all cursor-pointer"
                >
                  Sim, Pausar
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Diálogo de Confirmação de Reinício do Cronômetro Geral */}
      {isConfirmingReset && (
          <div
            key="reset-modal"
            id="reset-confirmation-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              onClick={cancelReset}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            />

            <div className="relative bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-700 z-10 flex flex-col gap-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/30 text-rose-500">
                <RotateCcw className="h-6 w-6" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Reiniciar cronômetro geral</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                  Isso vai <strong className="text-slate-800 dark:text-slate-200">zerar o tempo total</strong> e todos os tempos registrados em todos os cards. Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="flex gap-3 mt-1">
                <button
                  id="btn-cancel-reset"
                  onClick={cancelReset}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-sm transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirm-reset"
                  onClick={confirmReset}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 font-semibold text-sm shadow-md shadow-rose-100 dark:shadow-rose-900/30 transition-all cursor-pointer"
                >
                  Sim, reiniciar
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Diálogo de Confirmação / Resultado da Exportação para o Azure */}
      {isConfirmingExport && (
          <div
            key="export-modal"
            id="export-confirmation-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              onClick={isExporting ? undefined : closeExport}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            />

            <div className="relative bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-700 z-10 flex flex-col gap-5">
              {/* Vista de confirmação (antes de exportar) */}
              {!exportResult && (
                <>
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/30 text-emerald-600 shrink-0">
                      <UploadCloud className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Confirmar Exportação</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Card {selectedCardObj ? `#${selectedCardObj.id} — ${selectedCardObj.title}` : ''}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    As horas abaixo (arredondadas para múltiplos de 15 min) serão gravadas no campo <strong className="text-slate-700 dark:text-slate-200">Completed Work</strong> de cada task correspondente do card (substituindo o valor atual).
                  </p>

                  {exportRows.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                      {exportRows.map((row) => (
                        <div key={row.tag} className="flex items-center justify-between px-4 py-2.5 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-500/20">[{row.tag}]</span>
                            <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono text-slate-800 dark:text-slate-100 font-semibold">{row.hours.toFixed(2)} h</span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-2 font-mono">{formatTime(row.ms)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
                      Nenhum cronômetro com task correspondente possui tempo registrado.
                    </div>
                  )}

                  {/* Avisos de lançamento manual (sem task correspondente) */}
                  {manualWarnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 text-xs font-bold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Lançar manualmente no Azure</span>
                      </div>
                      {manualWarnings.map((w) => (
                        <p key={w.label} className="text-xs text-amber-700 dark:text-amber-300/90 leading-relaxed">
                          <strong>{w.label}</strong> ({formatTime(w.ms)}) não possui task correspondente no card — registre esse valor manualmente no Azure DevOps.
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-3 mt-1">
                    <button
                      onClick={closeExport}
                      disabled={isExporting}
                      className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-sm transition-all cursor-pointer disabled:opacity-60"
                    >
                      Cancelar
                    </button>
                    <button
                      id="btn-confirm-export"
                      onClick={confirmExport}
                      disabled={isExporting || exportRows.length === 0}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-semibold text-sm shadow-md shadow-emerald-100 dark:shadow-emerald-900/30 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {isExporting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Exportando...
                        </>
                      ) : (
                        'Confirmar Exportação'
                      )}
                    </button>
                  </div>
                </>
              )}

              {/* Vista de resultado (após exportar) */}
              {exportResult && (
                <>
                  <div className="flex items-center gap-3">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-full shrink-0 border ${
                      exportResult.ok
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/30 text-emerald-600'
                        : 'bg-rose-50 dark:bg-rose-500/10 border-rose-100 dark:border-rose-500/30 text-rose-600'
                    }`}>
                      {exportResult.ok ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {exportResult.ok ? 'Exportação concluída' : 'Falha na exportação'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {exportResult.ok && exportResult.data
                          ? `Card #${exportResult.data.card.id} — ${exportResult.data.card.title}`
                          : exportResult.message}
                      </p>
                    </div>
                  </div>

                  {exportResult.ok && exportResult.data && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                      {exportResult.data.results.map((r) => (
                        <div key={r.tag} className="flex items-center justify-between px-4 py-2.5 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-500/20">[{r.tag}]</span>
                            <span className="font-mono text-slate-700 dark:text-slate-200">{r.hours.toFixed(2)} h</span>
                          </div>
                          {r.status === 'updated' && (
                            <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Task #{r.taskId} atualizada
                            </span>
                          )}
                          {r.status === 'task_not_found' && (
                            <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> Task não encontrada
                            </span>
                          )}
                          {r.status === 'error' && (
                            <span className="flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 font-medium" title={r.message}>
                              <XCircle className="w-3.5 h-3.5" /> Erro
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reforça os avisos de lançamento manual após a exportação */}
                  {manualWarnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 text-xs font-bold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Lançar manualmente no Azure</span>
                      </div>
                      {manualWarnings.map((w) => (
                        <p key={w.label} className="text-xs text-amber-700 dark:text-amber-300/90 leading-relaxed">
                          <strong>{w.label}</strong> ({formatTime(w.ms)}) não possui task correspondente — registre manualmente.
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="flex mt-1">
                    <button
                      onClick={closeExport}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 font-semibold text-sm shadow-md transition-all cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

      {/* Conteúdo da Janela Flutuante (Picture-in-Picture) */}
      {pipContainer && createPortal(
        <div
          style={{
            fontFamily: 'Inter, system-ui, sans-serif',
            boxSizing: 'border-box',
            height: '100vh',
            width: '100vw',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            padding: '12px',
            textAlign: 'center',
            color: '#e2e8f0',
            background: 'linear-gradient(160deg, rgba(15,23,42,0.34), rgba(2,6,23,0.44))',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            borderTop: '2px solid rgba(59,130,246,0.35)',
          }}
        >
          {selectedCardObj && (
            <div
              style={{
                fontSize: '10px',
                color: '#64748b',
                maxWidth: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                letterSpacing: '0.04em',
              }}
            >
              #{selectedCardObj.id} · {selectedCardObj.title}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: activeSlotIndex !== null ? '#93c5fd' : '#94a3b8',
            }}
          >
            {activeSlotIndex !== null && (
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: '#3b82f6',
                  boxShadow: '0 0 8px 1px rgba(59,130,246,0.9)',
                }}
              />
            )}
            {pipLabel}
          </div>
          <div
            style={{
              fontFamily: 'JetBrains Mono, ui-monospace, monospace',
              fontSize: '38px',
              fontWeight: 700,
              lineHeight: 1,
              letterSpacing: '0.04em',
              color: '#ffffff',
            }}
          >
            {pipBig}
          </div>
          <div
            style={{
              fontFamily: 'JetBrains Mono, ui-monospace, monospace',
              fontSize: '11px',
              color: '#94a3b8',
              letterSpacing: '0.05em',
            }}
          >
            {pipSubtitle}
          </div>
        </div>,
        pipContainer,
      )}

      {/* Nota de rodapé da página */}
      <div className="mt-6 text-[11px] text-slate-400 dark:text-slate-500 select-none flex items-center gap-1.5 font-mono">
        <span>© 2026</span>
        <span>•</span>
        <span>Todos os dados são persistidos apenas em memória temporária.</span>
      </div>
    </div>
  );
}
