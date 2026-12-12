import React, { useState, useEffect, useMemo } from 'react';
import {
  Search, CheckCircle2, Wifi, WifiOff,
  Paintbrush, ClipboardList, RotateCcw,
  Smartphone, Download, ChevronRight,
  Plus, Ruler, Layers, Award, AlertCircle
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getFirestore, collection, doc, onSnapshot, setDoc,
  writeBatch, enableIndexedDbPersistence
} from 'firebase/firestore';
import rawPaintData from './dadosPintura.json';
import { firebaseConfig } from './firebaseConfig';

// Inicialização segura do Firebase
let db = null;
const isFirebaseConfigured = firebaseConfig.apiKey && !firebaseConfig.apiKey.includes('COLE_SUA');

if (isFirebaseConfigured) {
  try {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    enableIndexedDbPersistence(db).catch((err) => {
      console.warn('Aviso persistência offline:', err.code);
    });
  } catch (e) {
    console.error('Erro Firebase:', e);
  }
}

const PERFIS = [
  { id: 'encarregado', label: 'Encarregado de Pintura', desc: 'Apontamento por metro (m) ou percentual (%) nas 4 etapas', podeEditar: true, podeCadastrar: false, podeReabrir: false },
  { id: 'supervisor', label: 'Supervisor de Pintura', desc: 'Conferência de frentes, apontamento e cadastro de equipamentos/linhas', podeEditar: true, podeCadastrar: true, podeReabrir: true },
  { id: 'coordenador', label: 'Coordenador de Campo', desc: 'Gestão de frentes, inclusão de itens e retrabalho', podeEditar: true, podeCadastrar: true, podeReabrir: true },
  { id: 'planejamento', label: 'Planejamento & Controle', desc: 'Acompanhamento de metragem, esquemas e exportação CSV', podeEditar: true, podeCadastrar: true, podeReabrir: true },
  { id: 'engenheiro', label: 'Engenheiro / Inspetor CQ', desc: 'Inspeção de esquema/cor RAL, auditoria e indicadores', podeEditar: true, podeCadastrar: true, podeReabrir: true },
  { id: 'gerencia', label: 'Gerência', desc: 'Visão executiva consolidada por esquema e pacote (leitura)', podeEditar: false, podeCadastrar: false, podeReabrir: false },
];

const EQUIPES_PADRAO = [
  'Encarregado 01 — Jateamento & Preparação',
  'Encarregado 02 — Pintura Power Cycle',
  'Encarregado 03 — Pintura BOP & Pipe Racks',
  'Encarregado 04 — Equipamentos & Estruturas',
];

const COLOR_DOTS = {
  GREEN: 'bg-emerald-500',
  BLUE: 'bg-blue-500',
  WHITE: 'bg-white border border-slate-400',
  YELLOW: 'bg-yellow-400',
  ALUMINIUM: 'bg-slate-300 border border-slate-400',
  ORANGE: 'bg-orange-500',
  RED: 'bg-red-600',
  'LIGHT GRAY': 'bg-gray-400',
};

// 4 Etapas Iguais (25% Tratamento/Jateamento + 25% Primer + 25% Intermediário + 25% Acabamento)
function calcWeightedPct(tratPct, primerPct, interPct, acabPct) {
  const t = Math.min(100, Math.max(0, Number(tratPct) || 0));
  const p = Math.min(100, Math.max(0, Number(primerPct) || 0));
  const i = Math.min(100, Math.max(0, Number(interPct) || 0));
  const a = Math.min(100, Math.max(0, Number(acabPct) || 0));
  return Math.round(((t + p + i + a) / 4) * 10) / 10;
}

function hydrateInitialItems() {
  return rawPaintData.map((r) => {
    const comp = Number(r[10]) || 0;
    const basePct = Number(r[11]) || 0;
    const execM = Math.round(((comp * basePct) / 100) * 100) / 100;
    return {
      id: r[0],
      tipo: r[1], // 'TUB' | 'EQP'
      tag: r[2],
      dn: r[3],
      material: r[4],
      esquema: r[5], // Coluna Z (E1, E5, E14, E3, E10, E9)
      cor: r[6],     // Coluna AA (GREEN, BLUE, WHITE, etc.)
      ral: r[7],     // Coluna AU (Munsell / RAL)
      pacote: r[8],  // Coluna AX (Power Cycle, BOP, GERAL)
      iso: r[9],
      comp,
      pct: basePct,
      pctTrat: basePct,
      pctPrimer: basePct,
      pctInter: basePct,
      pctAcab: basePct,
      mTrat: execM,
      mPrimer: execM,
      mInter: execM,
      mAcab: execM,
      equipe: '',
      obs: '',
      atualizadoPor: 'Lista de Linhas Rev.6 + MTO',
      atualizadoEm: '11/12/2026',
    };
  });
}

function normalizeItem(it) {
  const basePct = Number(it.pct) || 0;
  const comp = Number(it.comp) || 0;
  const pctTrat = it.pctTrat !== undefined ? Number(it.pctTrat) : basePct;
  const pctPrimer = it.pctPrimer !== undefined ? Number(it.pctPrimer) : basePct;
  const pctInter = it.pctInter !== undefined ? Number(it.pctInter) : basePct;
  const pctAcab = it.pctAcab !== undefined ? Number(it.pctAcab) : basePct;
  const mTrat = it.mTrat !== undefined ? Number(it.mTrat) : Math.round(((comp * pctTrat) / 100) * 100) / 100;
  const mPrimer = it.mPrimer !== undefined ? Number(it.mPrimer) : Math.round(((comp * pctPrimer) / 100) * 100) / 100;
  const mInter = it.mInter !== undefined ? Number(it.mInter) : Math.round(((comp * pctInter) / 100) * 100) / 100;
  const mAcab = it.mAcab !== undefined ? Number(it.mAcab) : Math.round(((comp * pctAcab) / 100) * 100) / 100;
  return { ...it, pctTrat, pctPrimer, pctInter, pctAcab, mTrat, mPrimer, mInter, mAcab };
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('pintura_azulao_user_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loginRole, setLoginRole] = useState('encarregado');
  const [loginName, setLoginName] = useState('');
  const [loginEquipe, setLoginEquipe] = useState(EQUIPES_PADRAO[0]);
  const [equipesList, setEquipesList] = useState(() => {
    try {
      const saved = localStorage.getItem('pintura_azulao_equipes');
      return saved ? JSON.parse(saved) : EQUIPES_PADRAO;
    } catch {
      return EQUIPES_PADRAO;
    }
  });
  const [novaEquipeNome, setNovaEquipeNome] = useState('');

  // 1.644 linhas + equipamentos cadastrados
  const [items, setItems] = useState(() => {
    try {
      const cached = localStorage.getItem('pintura_azulao_items_v1');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(normalizeItem);
      }
    } catch {}
    return hydrateInitialItems();
  });

  // Rede e fila offline
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const effectiveOnline = isOnline && !simulatedOffline;

  const [pendingQueue, setPendingQueue] = useState(() => {
    try {
      const q = localStorage.getItem('pintura_azulao_queue_v1');
      return q ? JSON.parse(q) : [];
    } catch {
      return [];
    }
  });

  const [auditLogs, setAuditLogs] = useState(() => {
    try {
      const l = localStorage.getItem('pintura_azulao_logs_v1');
      return l ? JSON.parse(l) : [];
    } catch {
      return [];
    }
  });

  // Navegação e Filtros
  const [activeTab, setActiveTab] = useState('campo'); // campo | painel | novo | retrabalho | app
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTipo, setFilterTipo] = useState('TODOS'); // TODOS | TUB | EQP
  const [filterEsquema, setFilterEsquema] = useState('TODOS');
  const [filterCor, setFilterCor] = useState('TODAS');
  const [filterPacote, setFilterPacote] = useState('TODOS');
  const [filterStatus, setFilterStatus] = useState('PENDENTES'); // TODOS | PENDENTES | ANDAMENTO | CONCLUIDOS
  const [visibleLimit, setVisibleLimit] = useState(60);

  // Modal de apontamento (Metro Linear OU Percentual nas 4 etapas)
  const [selectedItem, setSelectedItem] = useState(null);
  const [entryMode, setEntryMode] = useState('METROS'); // 'METROS' | 'PCT'
  const [compEditInput, setCompEditInput] = useState(0);
  const [tratVal, setTratVal] = useState(0);
  const [primerVal, setPrimerVal] = useState(0);
  const [interVal, setInterVal] = useState(0);
  const [acabVal, setAcabVal] = useState(0);
  const [teamInput, setTeamInput] = useState('');
  const [obsInput, setObsInput] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [completedBanner, setCompletedBanner] = useState(null);

  // Modal de retrabalho / reabertura
  const [reworkItem, setReworkItem] = useState(null);
  const [reworkTrat, setReworkTrat] = useState(0);
  const [reworkPrimer, setReworkPrimer] = useState(0);
  const [reworkInter, setReworkInter] = useState(0);
  const [reworkAcab, setReworkAcab] = useState(0);
  const [reworkReason, setReworkReason] = useState('');

  // Formulário Novo Item (Equipamento ou Linha Extra)
  const [novoTipo, setNovoTipo] = useState('EQP');
  const [novoTag, setNovoTag] = useState('');
  const [novoPacote, setNovoPacote] = useState('Power Cycle');
  const [novoEsquema, setNovoEsquema] = useState('E5');
  const [novaCor, setNovaCor] = useState('GREEN');
  const [novoMaterial, setNovoMaterial] = useState('CARBON STEEL');
  const [novoDn, setNovoDn] = useState('-');
  const [novoComp, setNovoComp] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('pintura_azulao_items_v1', JSON.stringify(items));
    } catch (e) {
      console.warn('LocalStorage quota:', e);
    }
  }, [items]);

  useEffect(() => {
    localStorage.setItem('pintura_azulao_queue_v1', JSON.stringify(pendingQueue));
  }, [pendingQueue]);

  useEffect(() => {
    localStorage.setItem('pintura_azulao_logs_v1', JSON.stringify(auditLogs));
  }, [auditLogs]);

  // Escuta em tempo real no Firebase (coleções exclusivas da Pintura)
  useEffect(() => {
    if (!db) return;
    const unsubItems = onSnapshot(collection(db, 'pintura_ute_azulao_itens'), (snap) => {
      if (snap.empty) return;
      const cloudMap = {};
      snap.forEach((docSnap) => {
        cloudMap[docSnap.id] = docSnap.data();
      });

      setItems((prev) => {
        const updatedExisting = prev.map((it) =>
          cloudMap[it.id] ? normalizeItem({ ...it, ...cloudMap[it.id] }) : it
        );
        const existingIds = new Set(prev.map((it) => it.id));
        const brandNew = Object.values(cloudMap)
          .filter((c) => c.id && !existingIds.has(c.id))
          .map(normalizeItem);
        return [...brandNew, ...updatedExisting];
      });
    });

    const unsubLogs = onSnapshot(collection(db, 'pintura_ute_azulao_historico'), (snap) => {
      if (snap.empty) return;
      const cloudLogs = [];
      snap.forEach((d) => cloudLogs.push(d.data()));
      cloudLogs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      setAuditLogs((prev) => {
        const unsynced = prev.filter((l) => !l.synced);
        const merged = [...unsynced, ...cloudLogs];
        const seen = new Set();
        return merged.filter((x) => {
          if (seen.has(x.id)) return false;
          seen.add(x.id);
          return true;
        }).slice(0, 250);
      });
    });

    return () => {
      unsubItems();
      unsubLogs();
    };
  }, []);

  // Sincronização automática da fila offline ao voltar o sinal
  useEffect(() => {
    if (!effectiveOnline || pendingQueue.length === 0) return;

    const flushQueue = async () => {
      const queueCopy = [...pendingQueue];
      const nowCloud = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

      if (db) {
        try {
          const batch = writeBatch(db);
          queueCopy.forEach((entry) => {
            batch.set(doc(db, 'pintura_ute_azulao_itens', entry.itemId), entry.payload, { merge: true });
            if (entry.logEntry) {
              batch.set(doc(db, 'pintura_ute_azulao_historico', entry.logId), {
                ...entry.logEntry,
                synced: true,
                cloudTime: nowCloud,
              }, { merge: true });
            }
          });
          await batch.commit();
        } catch (err) {
          console.error('Erro sincronização offline:', err);
          return;
        }
      }

      setAuditLogs((prev) =>
        prev.map((log) =>
          queueCopy.some((q) => q.logId === log.id)
            ? { ...log, synced: true, cloudTime: nowCloud }
            : log
        )
      );
      setPendingQueue([]);
      showToast(`✅ ${queueCopy.length} apontamento(s) sincronizado(s) com a nuvem!`);
    };

    flushQueue();
  }, [effectiveOnline, pendingQueue]);

  const handleLogin = (e) => {
    e.preventDefault();
    const perfilObj = PERFIS.find((r) => r.id === loginRole) || PERFIS[0];
    const finalName =
      loginRole === 'encarregado'
        ? loginName.trim() || loginEquipe
        : loginName.trim() || perfilObj.label;

    const newUser = {
      role: perfilObj.id,
      roleLabel: perfilObj.label,
      name: finalName,
      podeEditar: perfilObj.podeEditar,
      podeCadastrar: perfilObj.podeCadastrar,
      podeReabrir: perfilObj.podeReabrir,
    };
    setUser(newUser);
    localStorage.setItem('pintura_azulao_user_v1', JSON.stringify(newUser));
    if (perfilObj.id === 'gerencia') setActiveTab('painel');
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('pintura_azulao_user_v1');
  };

  // Listas de filtros únicos
  const uniqueEsquemas = useMemo(() => {
    const s = new Set(items.map((i) => i.esquema).filter(Boolean));
    return ['TODOS', ...Array.from(s).sort()];
  }, [items]);

  const uniqueCores = useMemo(() => {
    const s = new Set(items.map((i) => i.cor).filter((c) => c && c !== '-'));
    return ['TODAS', ...Array.from(s).sort()];
  }, [items]);

  const uniquePacotes = useMemo(() => {
    const s = new Set(items.map((i) => i.pacote).filter(Boolean));
    return ['TODOS', ...Array.from(s).sort()];
  }, [items]);

  // Indicadores Gerais (KPIs)
  const kpis = useMemo(() => {
    const total = items.length;
    let tubCount = 0;
    let eqpCount = 0;
    let concluidos = 0;
    let emAndamento = 0;
    let totalMetros = 0;
    let execMetros = 0;
    let somaPct = 0;

    items.forEach((it) => {
      const p = Number(it.pct) || 0;
      const c = Number(it.comp) || 0;
      somaPct += p;
      if (it.tipo === 'EQP') eqpCount += 1;
      else tubCount += 1;

      if (p >= 100) concluidos += 1;
      else if (p > 0) emAndamento += 1;

      if (c > 0) {
        totalMetros += c;
        execMetros += (c * p) / 100;
      }
    });

    const pctMetros = totalMetros > 0 ? (execMetros / totalMetros) * 100 : 0;
    const mediaItens = total > 0 ? somaPct / total : 0;

    return {
      total,
      tubCount,
      eqpCount,
      concluidos,
      emAndamento,
      totalMetros,
      execMetros,
      pctMetros,
      mediaItens,
    };
  }, [items]);

  // Resumo por Esquema de Pintura (Coluna Z)
  const esquemasBreakdown = useMemo(() => {
    const map = {};
    items.forEach((it) => {
      const esq = it.esquema || 'OUTROS';
      if (!map[esq]) map[esq] = { esquema: esq, qtd: 0, concluidos: 0, totalM: 0, execM: 0, somaPct: 0 };
      const p = Number(it.pct) || 0;
      const c = Number(it.comp) || 0;
      map[esq].qtd += 1;
      map[esq].somaPct += p;
      if (p >= 100) map[esq].concluidos += 1;
      map[esq].totalM += c;
      map[esq].execM += (c * p) / 100;
    });
    return Object.values(map)
      .map((g) => ({
        ...g,
        pct: g.totalM > 0 ? (g.execM / g.totalM) * 100 : g.qtd > 0 ? g.somaPct / g.qtd : 0,
      }))
      .sort((a, b) => b.qtd - a.qtd);
  }, [items]);

  // Lista filtrada
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      const p = Number(it.pct) || 0;
      if (filterTipo !== 'TODOS' && it.tipo !== filterTipo) return false;
      if (filterEsquema !== 'TODOS' && it.esquema !== filterEsquema) return false;
      if (filterCor !== 'TODAS' && it.cor !== filterCor) return false;
      if (filterPacote !== 'TODOS' && it.pacote !== filterPacote) return false;
      if (filterStatus === 'PENDENTES' && p >= 100) return false;
      if (filterStatus === 'ANDAMENTO' && (p <= 0 || p >= 100)) return false;
      if (filterStatus === 'CONCLUIDOS' && p < 100) return false;
      if (q) {
        const hay = `${it.tag} ${it.esquema} ${it.cor} ${it.ral} ${it.material} ${it.pacote} ${it.iso}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterTipo, filterEsquema, filterCor, filterPacote, filterStatus]);

  // Abrir modal de apontamento
  const openItemModal = (item) => {
    if (!user?.podeEditar) {
      showToast('Perfil Gerência possui acesso somente leitura.');
      return;
    }
    const norm = normalizeItem(item);
    setSelectedItem(norm);
    setCompEditInput(norm.comp || 0);
    const hasLinear = norm.comp > 0;
    setEntryMode(hasLinear ? 'METROS' : 'PCT');

    if (hasLinear) {
      setTratVal(Number(((norm.comp * norm.pctTrat) / 100).toFixed(2)));
      setPrimerVal(Number(((norm.comp * norm.pctPrimer) / 100).toFixed(2)));
      setInterVal(Number(((norm.comp * norm.pctInter) / 100).toFixed(2)));
      setAcabVal(Number(((norm.comp * norm.pctAcab) / 100).toFixed(2)));
    } else {
      setTratVal(norm.pctTrat);
      setPrimerVal(norm.pctPrimer);
      setInterVal(norm.pctInter);
      setAcabVal(norm.pctAcab);
    }

    setTeamInput(norm.equipe || user.name);
    setObsInput(norm.obs || '');
  };

  // Alternar entre Metros Lineares (m) e Percentual (%)
  const handleSwitchEntryMode = (newMode) => {
    if (!selectedItem || newMode === entryMode) return;
    const comp = Number(compEditInput) || 0;
    if (newMode === 'METROS' && comp <= 0) {
      showToast('⚠️ Informe o comprimento total (m) acima para lançar em metros lineares.');
      return;
    }
    if (newMode === 'METROS' && comp > 0) {
      setTratVal(Number(((comp * (Number(tratVal) || 0)) / 100).toFixed(2)));
      setPrimerVal(Number(((comp * (Number(primerVal) || 0)) / 100).toFixed(2)));
      setInterVal(Number(((comp * (Number(interVal) || 0)) / 100).toFixed(2)));
      setAcabVal(Number(((comp * (Number(acabVal) || 0)) / 100).toFixed(2)));
    } else if (newMode === 'PCT' && comp > 0) {
      setTratVal(Math.min(100, Math.round(((Number(tratVal) || 0) / comp) * 1000) / 10));
      setPrimerVal(Math.min(100, Math.round(((Number(primerVal) || 0) / comp) * 1000) / 10));
      setInterVal(Math.min(100, Math.round(((Number(interVal) || 0) / comp) * 1000) / 10));
      setAcabVal(Math.min(100, Math.round(((Number(acabVal) || 0) / comp) * 1000) / 10));
    }
    setEntryMode(newMode);
  };

  // Cálculo em tempo real dentro do modal
  const modalPreview = useMemo(() => {
    if (!selectedItem) {
      return {
        pctTrat: 0, pctPrimer: 0, pctInter: 0, pctAcab: 0,
        mTrat: 0, mPrimer: 0, mInter: 0, mAcab: 0,
        weightedPct: 0, execM: 0
      };
    }
    const comp = Math.max(0, Number(compEditInput) || 0);
    let pctTrat = 0, pctPrimer = 0, pctInter = 0, pctAcab = 0;
    let mTrat = 0, mPrimer = 0, mInter = 0, mAcab = 0;

    if (entryMode === 'METROS' && comp > 0) {
      mTrat = Math.min(comp, Math.max(0, Number(tratVal) || 0));
      mPrimer = Math.min(comp, Math.max(0, Number(primerVal) || 0));
      mInter = Math.min(comp, Math.max(0, Number(interVal) || 0));
      mAcab = Math.min(comp, Math.max(0, Number(acabVal) || 0));
      pctTrat = Math.round((mTrat / comp) * 1000) / 10;
      pctPrimer = Math.round((mPrimer / comp) * 1000) / 10;
      pctInter = Math.round((mInter / comp) * 1000) / 10;
      pctAcab = Math.round((mAcab / comp) * 1000) / 10;
    } else {
      pctTrat = Math.min(100, Math.max(0, Number(tratVal) || 0));
      pctPrimer = Math.min(100, Math.max(0, Number(primerVal) || 0));
      pctInter = Math.min(100, Math.max(0, Number(interVal) || 0));
      pctAcab = Math.min(100, Math.max(0, Number(acabVal) || 0));
      mTrat = Math.round(((comp * pctTrat) / 100) * 100) / 100;
      mPrimer = Math.round(((comp * pctPrimer) / 100) * 100) / 100;
      mInter = Math.round(((comp * pctInter) / 100) * 100) / 100;
      mAcab = Math.round(((comp * pctAcab) / 100) * 100) / 100;
    }

    const weightedPct = calcWeightedPct(pctTrat, pctPrimer, pctInter, pctAcab);
    const execM = Math.round(((comp * weightedPct) / 100) * 100) / 100;
    return {
      pctTrat, pctPrimer, pctInter, pctAcab,
      mTrat, mPrimer, mInter, mAcab,
      weightedPct, execM
    };
  }, [selectedItem, entryMode, compEditInput, tratVal, primerVal, interVal, acabVal]);

  // Confirmar apontamento
  const handleConfirmUpdate = async () => {
    if (!selectedItem) return;
    const compFinal = Math.max(0, Number(compEditInput) || 0);
    const {
      pctTrat, pctPrimer, pctInter, pctAcab,
      mTrat, mPrimer, mInter, mAcab,
      weightedPct
    } = modalPreview;

    const concluiuAgora = weightedPct >= 100 && (Number(selectedItem.pct) || 0) < 100;
    const nowTs = Date.now();
    const horaCampo = new Date(nowTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const dataStr = new Date(nowTs).toLocaleDateString('pt-BR');
    const logId = `PNT-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;

    const payload = {
      comp: compFinal,
      pct: weightedPct,
      pctTrat,
      pctPrimer,
      pctInter,
      pctAcab,
      mTrat,
      mPrimer,
      mInter,
      mAcab,
      equipe: teamInput.trim() || user.name,
      obs: obsInput.trim(),
      atualizadoPor: `${user.name} (${user.roleLabel})`,
      atualizadoEm: `${dataStr} ${horaCampo}`,
    };

    setItems((prev) =>
      prev.map((it) => (it.id === selectedItem.id ? { ...it, ...payload } : it))
    );

    const stageDetail =
      compFinal > 0
        ? `Trat: ${mTrat.toFixed(1)}m (${pctTrat}%) | Primer: ${mPrimer.toFixed(1)}m (${pctPrimer}%) | Interm: ${mInter.toFixed(1)}m (${pctInter}%) | Acab: ${mAcab.toFixed(1)}m (${pctAcab}%)`
        : `Trat: ${pctTrat}% | Primer: ${pctPrimer}% | Interm: ${pctInter}% | Acab: ${pctAcab}%`;

    const newLog = {
      id: logId,
      timestamp: nowTs,
      itemId: selectedItem.id,
      tag: selectedItem.tag,
      esquema: selectedItem.esquema,
      cor: selectedItem.cor,
      oldPct: selectedItem.pct,
      newPct: weightedPct,
      stageDetail,
      user: user.name,
      role: user.roleLabel,
      fieldTime: `${dataStr} ${horaCampo}`,
      cloudTime: effectiveOnline ? horaCampo : 'Aguardando sinal...',
      synced: effectiveOnline,
      type: concluiuAgora ? 'CONCLUÍDO' : 'AVANÇO',
    };
    setAuditLogs((prev) => [newLog, ...prev.slice(0, 249)]);

    if (effectiveOnline) {
      if (db) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'pintura_ute_azulao_itens', selectedItem.id), payload, { merge: true });
          batch.set(doc(db, 'pintura_ute_azulao_historico', logId), newLog);
          await batch.commit();
        } catch (err) {
          console.error('Erro Firestore:', err);
          setPendingQueue((prev) => [...prev, { logId, itemId: selectedItem.id, payload, logEntry: newLog }]);
        }
      }
      if (concluiuAgora) {
        setCompletedBanner({
          tag: selectedItem.tag,
          esquema: selectedItem.esquema,
          cor: selectedItem.cor,
          usuario: user.name,
        });
      } else {
        showToast(`✅ ${selectedItem.tag}: Avanço de ${weightedPct}% registrado!`);
      }
    } else {
      setPendingQueue((prev) => [...prev, { logId, itemId: selectedItem.id, payload, logEntry: newLog }]);
      if (concluiuAgora) {
        setCompletedBanner({
          tag: selectedItem.tag,
          esquema: selectedItem.esquema,
          cor: selectedItem.cor,
          usuario: `${user.name} (Salvo Offline)`,
        });
      } else {
        showToast(`📴 Salvo offline (${weightedPct}%). Sincronizará ao voltar o sinal.`);
      }
    }

    setSelectedItem(null);
  };

  // Confirmar Retrabalho / Reabertura
  const handleConfirmRework = async () => {
    if (!reworkItem) return;
    if (!reworkReason.trim()) {
      showToast('⚠️ Informe o motivo técnico do retrabalho.');
      return;
    }
    const t = Math.min(100, Math.max(0, Number(reworkTrat) || 0));
    const p = Math.min(100, Math.max(0, Number(reworkPrimer) || 0));
    const i = Math.min(100, Math.max(0, Number(reworkInter) || 0));
    const a = Math.min(100, Math.max(0, Number(reworkAcab) || 0));
    const newWeighted = Math.min(99.9, calcWeightedPct(t, p, i, a));
    const comp = reworkItem.comp || 0;

    const nowTs = Date.now();
    const horaCampo = new Date(nowTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const dataStr = new Date(nowTs).toLocaleDateString('pt-BR');
    const logId = `RWK-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;

    const payload = {
      pct: newWeighted,
      pctTrat: t,
      pctPrimer: p,
      pctInter: i,
      pctAcab: a,
      mTrat: Math.round(((comp * t) / 100) * 100) / 100,
      mPrimer: Math.round(((comp * p) / 100) * 100) / 100,
      mInter: Math.round(((comp * i) / 100) * 100) / 100,
      mAcab: Math.round(((comp * a) / 100) * 100) / 100,
      obs: `[RETRABALHO] ${reworkReason.trim()}`,
      atualizadoPor: `${user.name} (${user.roleLabel})`,
      atualizadoEm: `${dataStr} ${horaCampo}`,
    };

    setItems((prev) =>
      prev.map((it) => (it.id === reworkItem.id ? { ...it, ...payload } : it))
    );

    const newLog = {
      id: logId,
      timestamp: nowTs,
      itemId: reworkItem.id,
      tag: reworkItem.tag,
      esquema: reworkItem.esquema,
      cor: reworkItem.cor,
      oldPct: reworkItem.pct,
      newPct: newWeighted,
      stageDetail: `Motivo: ${reworkReason.trim()} (Trat ${t}% | Primer ${p}% | Interm ${i}% | Acab ${a}%)`,
      user: user.name,
      role: user.roleLabel,
      fieldTime: `${dataStr} ${horaCampo}`,
      cloudTime: effectiveOnline ? horaCampo : 'Aguardando sinal...',
      synced: effectiveOnline,
      type: 'RETRABALHO',
    };
    setAuditLogs((prev) => [newLog, ...prev.slice(0, 249)]);

    if (effectiveOnline && db) {
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'pintura_ute_azulao_itens', reworkItem.id), payload, { merge: true });
        batch.set(doc(db, 'pintura_ute_azulao_historico', logId), newLog);
        await batch.commit();
      } catch {
        setPendingQueue((prev) => [...prev, { logId, itemId: reworkItem.id, payload, logEntry: newLog }]);
      }
    } else if (!effectiveOnline) {
      setPendingQueue((prev) => [...prev, { logId, itemId: reworkItem.id, payload, logEntry: newLog }]);
    }

    showToast(`🔄 ${reworkItem.tag} reaberta para ${newWeighted}%.`);
    setReworkItem(null);
    setReworkReason('');
  };

  // Cadastrar Novo Item (Equipamento ou Linha Extra)
  const handleAddNewItem = async (e) => {
    e.preventDefault();
    if (!user?.podeCadastrar) {
      showToast('Apenas Supervisor, Coordenador, Planejamento ou Engenheiro podem cadastrar itens.');
      return;
    }
    if (!novoTag.trim()) {
      showToast('⚠️ Informe a TAG da linha ou equipamento.');
      return;
    }

    const cleanTag = novoTag.trim().toUpperCase();
    const novoId = `${novoTipo}_${cleanTag.replace(/[^A-Z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
    const nowStr = new Date().toLocaleDateString('pt-BR');
    const compNum = Math.max(0, Number(novoComp) || 0);

    const novoRegistro = {
      id: novoId,
      tipo: novoTipo,
      tag: cleanTag,
      dn: novoDn.trim() || '-',
      material: novoMaterial,
      esquema: novoEsquema,
      cor: novaCor,
      ral: '-',
      pacote: novoPacote,
      iso: '-',
      comp: compNum,
      pct: 0,
      pctTrat: 0,
      pctPrimer: 0,
      pctInter: 0,
      pctAcab: 0,
      mTrat: 0,
      mPrimer: 0,
      mInter: 0,
      mAcab: 0,
      equipe: '',
      obs: 'Cadastrado pelo app',
      atualizadoPor: `${user.name} (${user.roleLabel})`,
      atualizadoEm: nowStr,
    };

    setItems((prev) => [novoRegistro, ...prev]);

    if (effectiveOnline && db) {
      try {
        await setDoc(doc(db, 'pintura_ute_azulao_itens', novoId), novoRegistro);
      } catch {
        setPendingQueue((prev) => [...prev, { logId: `NEW-${Date.now()}`, itemId: novoId, payload: novoRegistro }]);
      }
    } else {
      setPendingQueue((prev) => [...prev, { logId: `NEW-${Date.now()}`, itemId: novoId, payload: novoRegistro }]);
    }

    setNovoTag('');
    setNovoComp('');
    setActiveTab('campo');
    showToast(`✅ ${novoTipo === 'EQP' ? 'Equipamento' : 'Linha'} "${cleanTag}" cadastrado!`);
  };

  // Exportar Planilha CSV para Excel
  const handleExportCSV = () => {
    const header = [
      'TIPO', 'TAG', 'DN', 'MATERIAL', 'ESQUEMA_PINTURA_Z', 'COR_AA', 'CODIGO_RAL_AU',
      'PACOTE', 'ISOMETRICO', 'COMP_TOTAL_M',
      'TRATAMENTO_PCT', 'TRATAMENTO_M',
      'PRIMER_PCT', 'PRIMER_M',
      'INTERMEDIARIO_PCT', 'INTERMEDIARIO_M',
      'ACABAMENTO_PCT', 'ACABAMENTO_M',
      'AVANCO_GERAL_PCT', 'METROS_MEDIDOS_M', 'STATUS',
      'EQUIPE', 'ATUALIZADO_POR', 'DATA_HORA', 'OBS'
    ];
    const rows = items.map((rawIt) => {
      const it = normalizeItem(rawIt);
      const execM = ((it.comp * it.pct) / 100).toFixed(2);
      const status = it.pct >= 100 ? 'CONCLUÍDO' : it.pct > 0 ? 'EM ANDAMENTO' : 'PENDENTE';
      return [
        it.tipo, `"${it.tag}"`, `"${it.dn}"`, `"${it.material}"`,
        `"${it.esquema}"`, `"${it.cor}"`, `"${it.ral}"`,
        `"${it.pacote}"`, `"${it.iso}"`, it.comp.toFixed(2),
        it.pctTrat, it.mTrat.toFixed(2),
        it.pctPrimer, it.mPrimer.toFixed(2),
        it.pctInter, it.mInter.toFixed(2),
        it.pctAcab, it.mAcab.toFixed(2),
        it.pct, execM, status,
        `"${it.equipe || ''}"`, `"${it.atualizadoPor || ''}"`, `"${it.atualizadoEm || ''}"`, `"${it.obs || ''}"`
      ].join(';');
    });
    const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Controle_Pintura_UTE_Azulao_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    showToast('📊 Planilha CSV da Pintura exportada!');
  };

  // ============================================================================
  // TELA DE LOGIN / SELEÇÃO DE PERFIL
  // ============================================================================
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col justify-center p-4">
        <div className="max-w-md w-full mx-auto bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-400">
              <Paintbrush className="w-7 h-7" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">UTE Azulão 950 MW • Pintura Industrial</span>
              <h1 className="text-xl font-extrabold text-white">Controle Pintura</h1>
            </div>
          </div>

          <p className="text-xs text-slate-300 mb-5 leading-relaxed">
            Gestão de Pintura em campo (<strong>{items.length} linhas/equipamentos</strong> • 4 etapas: Tratamento, Primer, Intermediário e Acabamento). Selecione seu perfil:
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">1. Seu Perfil na Obra</label>
              <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                {PERFIS.map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    onClick={() => setLoginRole(r.id)}
                    className={`text-left p-3 rounded-xl border transition ${
                      loginRole === r.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">{r.label}</span>
                      {loginRole === r.id && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">{r.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {loginRole === 'encarregado' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">2. Frente / Equipe Padrão</label>
                <select
                  value={loginEquipe}
                  onChange={(e) => setLoginEquipe(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  {equipesList.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {loginRole === 'encarregado' ? '3. Seu Nome (Opcional)' : '2. Seu Nome / Identificação'}
              </label>
              <input
                type="text"
                placeholder={loginRole === 'engenheiro' ? 'Ex.: Eng. Ricardo Costa' : 'Digite seu nome'}
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold py-3 rounded-xl text-sm shadow-lg transition flex items-center justify-center gap-2"
            >
              Entrar no Controle Pintura <ChevronRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-700/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>Banco: {isFirebaseConfigured ? 'Nuvem Conectada' : 'Local + Fila Offline'}</span>
            <span>Versão 1.0 • 4 Etapas (m / %)</span>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SHELL PRINCIPAL DO APLICATIVO
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-100 pb-24 flex flex-col">
      {/* BARRA SUPERIOR */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-5xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-500 text-slate-950 flex items-center justify-center font-black text-xs shrink-0">
              PNT
            </div>
            <div className="truncate">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm truncate">{user.name}</span>
                <span className="text-[10px] bg-slate-800 border border-slate-700 text-cyan-400 px-1.5 py-0.5 rounded font-semibold shrink-0">
                  {user.roleLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Pintura UTE Azulão • {kpis.concluidos}/{kpis.total} concluídos ({kpis.pctMetros.toFixed(1)}% em m)
              </p>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-700 shrink-0"
          >
            Trocar Perfil
          </button>
        </div>

        {/* FAIXA DE STATUS OFFLINE / ONLINE */}
        <div
          className={`px-3 py-1.5 text-xs font-semibold flex items-center justify-between ${
            effectiveOnline
              ? 'bg-emerald-950/90 text-emerald-300 border-t border-emerald-800/60'
              : 'bg-amber-600 text-slate-950'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {effectiveOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>
              {effectiveOnline
                ? pendingQueue.length > 0
                  ? `SINCRONIZANDO (${pendingQueue.length} pendentes)...`
                  : isFirebaseConfigured
                  ? 'ONLINE • SINCRONIZADO EM TEMPO REAL'
                  : 'ONLINE • MODO LOCAL'
                : `OFFLINE (SEM SINAL) • ${pendingQueue.length} APONTAMENTO(S) NA FILA`}
            </span>
          </div>

          <button
            onClick={() => setSimulatedOffline((v) => !v)}
            className={`text-[10px] px-2 py-0.5 rounded font-bold underline ${
              effectiveOnline ? 'bg-emerald-900/80 text-emerald-200' : 'bg-slate-900 text-amber-300'
            }`}
          >
            {simulatedOffline ? 'Restaurar Sinal' : 'Simular Sem Sinal'}
          </button>
        </div>
      </header>

      {/* TOAST DE NOTIFICAÇÃO */}
      {toastMsg && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-xl border border-cyan-400/50 max-w-[92vw] text-center">
          {toastMsg}
        </div>
      )}

      {/* AVISO DESTACADO DE ITEM CONCLUÍDO (100%) */}
      {completedBanner && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white max-w-sm w-full rounded-3xl p-6 text-center shadow-2xl border-2 border-emerald-500 space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <Award className="w-9 h-9" />
            </div>
            <div>
              <span className="inline-block text-xs font-black uppercase tracking-wider bg-emerald-600 text-white px-3 py-1 rounded-full">
                ✔ PINTURA CONCLUÍDA (100%)
              </span>
              <h3 className="font-black text-base text-slate-900 mt-3 break-all">{completedBanner.tag}</h3>
              <p className="text-xs text-slate-600 mt-1">
                Esquema: <strong>{completedBanner.esquema}</strong> • Cor: <strong>{completedBanner.cor}</strong>
              </p>
              <p className="text-[11px] text-emerald-700 font-bold mt-2">Finalizado por: {completedBanner.usuario}</p>
            </div>
            <button
              onClick={() => setCompletedBanner(null)}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm shadow-md"
            >
              Continuar Apontamentos
            </button>
          </div>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL */}
      <main className="max-w-5xl w-full mx-auto px-3 pt-3 flex-1">
        {/* ==================== ABA 1: CAMPO ==================== */}
        {activeTab === 'campo' && (
          <div className="space-y-3">
            <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar TAG da linha, Equipamento, Esquema (E1, E5...), Cor ou Material..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'PENDENTES', label: 'A Executar' },
                  { id: 'ANDAMENTO', label: `Em Andamento (${kpis.emAndamento})` },
                  { id: 'CONCLUIDOS', label: `Concluídos (${kpis.concluidos})` },
                  { id: 'TODOS', label: `Todos (${kpis.total})` },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => {
                      setFilterStatus(st.id);
                      setVisibleLimit(60);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      filterStatus === st.id
                        ? 'bg-slate-900 text-cyan-400'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={filterTipo}
                  onChange={(e) => setFilterTipo(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <option value="TODOS">Tipo: Todos ({kpis.total})</option>
                  <option value="TUB">Tubulação ({kpis.tubCount})</option>
                  <option value="EQP">Equipamentos ({kpis.eqpCount})</option>
                </select>

                <select
                  value={filterEsquema}
                  onChange={(e) => setFilterEsquema(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {uniqueEsquemas.map((esq) => (
                    <option key={esq} value={esq}>{esq === 'TODOS' ? 'Esquema: Todos' : `Esquema ${esq}`}</option>
                  ))}
                </select>

                <select
                  value={filterCor}
                  onChange={(e) => setFilterCor(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {uniqueCores.map((c) => (
                    <option key={c} value={c}>{c === 'TODAS' ? 'Cor: Todas' : c}</option>
                  ))}
                </select>

                <select
                  value={filterPacote}
                  onChange={(e) => setFilterPacote(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {uniquePacotes.map((pkg) => (
                    <option key={pkg} value={pkg}>{pkg === 'TODOS' ? 'Área/Pacote: Todos' : pkg}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between px-1 text-xs text-slate-500 font-medium">
              <span>Exibindo {Math.min(visibleLimit, filteredItems.length)} de {filteredItems.length} itens</span>
              <span className="text-emerald-700 font-bold">{kpis.concluidos} concluído(s)</span>
            </div>

            {/* Cards */}
            <div className="space-y-2.5">
              {filteredItems.slice(0, visibleLimit).map((rawIt) => {
                const item = normalizeItem(rawIt);
                const isDone = item.pct >= 100;
                const hasLinear = item.comp > 0;
                const dotClass = COLOR_DOTS[item.cor] || 'bg-slate-400';

                return (
                  <div
                    key={item.id}
                    onClick={() => openItemModal(item)}
                    className={`bg-white rounded-2xl p-3.5 shadow-sm border transition cursor-pointer active:scale-[0.99] ${
                      isDone
                        ? 'border-emerald-400 bg-emerald-50/40'
                        : item.pct > 0
                        ? 'border-cyan-400'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded bg-slate-900 text-cyan-400">
                            ESQ. {item.esquema}
                          </span>
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 flex items-center gap-1">
                            <span className={`w-2.5 h-2.5 rounded-full inline-block ${dotClass}`} />
                            {item.cor} {item.ral && item.ral !== '-' ? `(${item.ral})` : ''}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800">
                            {item.tipo === 'EQP'
                              ? 'EQUIPAMENTO'
                              : `Ø ${item.dn}" • ${hasLinear ? `${item.comp.toFixed(2)} m` : 'Sem metragem'}`}
                          </span>
                          {isDone && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded bg-emerald-600 text-white flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> CONCLUÍDO
                            </span>
                          )}
                        </div>

                        <h3 className="font-extrabold text-sm text-slate-900 break-all">{item.tag}</h3>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.material} • {item.pacote} {item.iso && item.iso !== '-' ? `• ISO: ${item.iso}` : ''}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-block text-sm font-black px-2.5 py-1 rounded-xl ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : item.pct > 0
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.pct}%
                        </span>
                      </div>
                    </div>

                    {/* 4 Etapas de Pintura */}
                    <div className="grid grid-cols-4 gap-1 mt-2.5 text-[10px]">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-1.5 py-1">
                        <span className="text-slate-400 block truncate">1. Tratam.</span>
                        <strong className="text-slate-800">
                          {hasLinear ? `${item.mTrat.toFixed(1)}m` : `${item.pctTrat}%`}
                        </strong>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-1.5 py-1">
                        <span className="text-slate-400 block truncate">2. Primer</span>
                        <strong className="text-slate-800">
                          {hasLinear ? `${item.mPrimer.toFixed(1)}m` : `${item.pctPrimer}%`}
                        </strong>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-1.5 py-1">
                        <span className="text-slate-400 block truncate">3. Interm.</span>
                        <strong className="text-slate-800">
                          {hasLinear ? `${item.mInter.toFixed(1)}m` : `${item.pctInter}%`}
                        </strong>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-1.5 py-1">
                        <span className="text-slate-400 block truncate">4. Acabam.</span>
                        <strong className="text-slate-800">
                          {hasLinear ? `${item.mAcab.toFixed(1)}m` : `${item.pctAcab}%`}
                        </strong>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-2">
                      <div
                        className={`h-full transition-all ${isDone ? 'bg-emerald-500' : 'bg-cyan-500'}`}
                        style={{ width: `${Math.min(100, item.pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                      <span>{item.equipe ? `Equipe: ${item.equipe}` : 'Toque para apontar (m ou %)'}</span>
                      <span>{item.atualizadoEm}</span>
                    </div>
                  </div>
                );
              })}

              {filteredItems.length > visibleLimit && (
                <button
                  onClick={() => setVisibleLimit((v) => v + 60)}
                  className="w-full py-3 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Carregar mais itens ({filteredItems.length - visibleLimit} restantes)...
                </button>
              )}

              {filteredItems.length === 0 && (
                <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
                  <p className="text-sm font-bold text-slate-700">Nenhum item encontrado com esse filtro.</p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setFilterTipo('TODOS');
                      setFilterEsquema('TODOS');
                      setFilterCor('TODAS');
                      setFilterPacote('TODOS');
                      setFilterStatus('TODOS');
                    }}
                    className="mt-3 text-xs font-bold text-cyan-700 underline"
                  >
                    Limpar filtros
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== ABA 2: PAINEL / PCP ==================== */}
        {activeTab === 'painel' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[11px] font-semibold text-slate-500">Total Cadastrado</span>
                <p className="text-xl font-black text-slate-900 mt-0.5">{kpis.total}</p>
                <span className="text-[10px] text-slate-400">{kpis.tubCount} linhas + {kpis.eqpCount} equip.</span>
              </div>
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[11px] font-semibold text-slate-500">Concluídos (100%)</span>
                <p className="text-xl font-black text-emerald-600 mt-0.5">{kpis.concluidos}</p>
                <span className="text-[10px] font-bold text-emerald-700">
                  {kpis.total > 0 ? ((kpis.concluidos / kpis.total) * 100).toFixed(1) : 0}% dos itens
                </span>
              </div>
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[11px] font-semibold text-slate-500">Metros Lineares Mapeados</span>
                <p className="text-lg font-black text-cyan-700 mt-0.5">{kpis.execMetros.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m</p>
                <span className="text-[10px] text-slate-400">de {kpis.totalMetros.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m ({kpis.pctMetros.toFixed(1)}%)</span>
              </div>
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                <span className="text-[11px] font-semibold text-slate-500">Avanço Médio Geral</span>
                <p className="text-xl font-black text-slate-900 mt-0.5">{kpis.mediaItens.toFixed(1)}%</p>
                <span className="text-[10px] text-slate-400">{kpis.emAndamento} em andamento</span>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">Exportar Planilha Geral da Pintura (Excel)</h3>
                <p className="text-xs text-slate-500">Baixe todos os itens com as 4 etapas (Tratamento, Primer, Intermediário e Acabamento) em m e %.</p>
              </div>
              <button
                onClick={handleExportCSV}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-4 h-4" /> Baixar Planilha CSV
              </button>
            </div>

            {/* Resumo por Esquema de Pintura (Coluna Z) */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <h3 className="font-extrabold text-sm text-slate-900">Avanço por Esquema de Pintura (Coluna Z)</h3>
              {esquemasBreakdown.map((g) => (
                <div key={g.esquema} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-slate-800">Esquema {g.esquema} ({g.qtd} itens)</span>
                    <span className="font-extrabold text-slate-900">
                      {g.pct.toFixed(1)}% ({g.concluidos}/{g.qtd} concluídos)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-600 rounded-full"
                      style={{ width: `${Math.min(100, g.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Histórico Permanente */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-extrabold text-sm text-slate-900">Histórico de Movimentos em Campo</h3>
                <span className="text-[11px] font-bold text-slate-400">{auditLogs.length} registros</span>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  Nenhum movimento registrado ainda. Todo lançamento feito em campo fica salvo aqui!
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              log.type === 'CONCLUÍDO'
                                ? 'bg-emerald-600 text-white'
                                : log.type === 'RETRABALHO'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-cyan-100 text-cyan-900'
                            }`}
                          >
                            {log.type}
                          </span>
                          <span className="font-bold text-slate-900 truncate">{log.tag}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Por <strong>{log.user}</strong> • {log.oldPct}% → <strong>{log.newPct}%</strong>
                        </p>
                        {log.stageDetail && (
                          <p className="text-[10px] text-slate-500 mt-0.5">{log.stageDetail}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0 text-[10px] text-slate-500">
                        <div>{log.fieldTime}</div>
                        <div className={log.synced ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                          {log.synced ? `Nuvem: ${log.cloudTime}` : 'Fila Offline'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== ABA 3: + NOVO ITEM (EQUIPAMENTO / LINHA) ==================== */}
        {activeTab === 'novo' && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div>
              <h2 className="font-extrabold text-base text-slate-900">Cadastrar Equipamento ou Linha Extra</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Adicione equipamentos mecânicos (bombas, vasos, estruturas, silenciadores) ou novas linhas de tubulação conforme forem liberadas.
              </p>
            </div>

            {!user?.podeCadastrar ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Somente Supervisor, Coordenador, Planejamento ou Engenheiro podem cadastrar novos itens.</span>
              </div>
            ) : (
              <form onSubmit={handleAddNewItem} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNovoTipo('EQP')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border transition ${
                      novoTipo === 'EQP'
                        ? 'bg-slate-900 text-cyan-400 border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    Equipamento / Estrutura
                  </button>
                  <button
                    type="button"
                    onClick={() => setNovoTipo('TUB')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border transition ${
                      novoTipo === 'TUB'
                        ? 'bg-slate-900 text-cyan-400 border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    Linha de Tubulação
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {novoTipo === 'EQP' ? 'TAG / Nome do Equipamento *' : 'TAG da Linha *'}
                  </label>
                  <input
                    type="text"
                    placeholder={novoTipo === 'EQP' ? 'Ex.: 20LAC10AP001 — BOMBA ÁGUA ALIMENTAÇÃO' : 'Ex.: 20LAB30BR001'}
                    value={novoTag}
                    onChange={(e) => setNovoTag(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Esquema de Pintura</label>
                    <select
                      value={novoEsquema}
                      onChange={(e) => setNovoEsquema(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-semibold"
                    >
                      {['E1', 'E3', 'E5', 'E9', 'E10', 'E14'].map((e) => (
                        <option key={e} value={e}>Esquema {e}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cor Final</label>
                    <select
                      value={novaCor}
                      onChange={(e) => setNovaCor(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-semibold"
                    >
                      {['GREEN', 'BLUE', 'WHITE', 'YELLOW', 'ALUMINIUM', 'ORANGE', 'RED', 'LIGHT GRAY'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Área / Pacote</label>
                    <select
                      value={novoPacote}
                      onChange={(e) => setNovoPacote(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2 py-2 text-xs font-semibold"
                    >
                      <option value="Power Cycle">Power Cycle</option>
                      <option value="BOP">BOP</option>
                      <option value="HRSG #21">HRSG #21</option>
                      <option value="GERAL">GERAL</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Diâmetro (DN)</label>
                    <input
                      type="text"
                      placeholder="Ex.: 8"
                      value={novoDn}
                      onChange={(e) => setNovoDn(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Comprim. (m) Opc.</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0 = por %"
                      value={novoComp}
                      onChange={(e) => setNovoComp(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Adicionar ao Controle Pintura
                </button>
              </form>
            )}
          </div>
        )}

        {/* ==================== ABA 4: RETRABALHO ==================== */}
        {activeTab === 'retrabalho' && (
          <div className="space-y-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <h2 className="font-extrabold text-base text-slate-900">Reabertura & Retrabalho por Etapa</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ajuste individualmente Tratamento, Primer, Intermediário ou Acabamento em caso de retoque ou reprovação de inspeção.
              </p>
            </div>

            <div className="space-y-2">
              {items
                .filter((it) => (Number(it.pct) || 0) > 0)
                .slice(0, 50)
                .map((rawIt) => {
                  const it = normalizeItem(rawIt);
                  return (
                    <div key={it.id} className="bg-white p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-cyan-800">Esq. {it.esquema} • {it.cor}</span>
                        <h4 className="font-bold text-xs text-slate-900 truncate">{it.tag}</h4>
                        <span className="text-[11px] text-slate-500">
                          Geral: <strong>{it.pct}%</strong> (T:{it.pctTrat}% | P:{it.pctPrimer}% | I:{it.pctInter}% | A:{it.pctAcab}%)
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          if (!user?.podeReabrir) {
                            showToast('Somente Supervisor, Coordenador, Planejamento ou Engenheiro podem reabrir.');
                            return;
                          }
                          setReworkItem(it);
                          setReworkTrat(it.pctTrat);
                          setReworkPrimer(it.pctPrimer);
                          setReworkInter(it.pctInter);
                          setReworkAcab(Math.max(0, it.pctAcab - 25));
                        }}
                        className="px-3 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-xs font-extrabold shrink-0"
                      >
                        Reabrir
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* ==================== ABA 5: INSTALAR APP & EQUIPES ==================== */}
        {activeTab === 'app' && (
          <div className="space-y-3">
            <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-md space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Aplicativo Offline no Celular</span>
              <h2 className="text-base font-extrabold">Instalar Controle Pintura na Tela Inicial</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Abra o link uma vez no Wi-Fi/4G para carregar todas as 1.644 linhas e instale na tela inicial:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                <div className="bg-slate-800 p-3 rounded-xl border border-slate-700 text-xs space-y-1">
                  <div className="font-extrabold text-cyan-400">📱 Android (Chrome)</div>
                  <p className="text-slate-300">1. Toque nos <strong>3 pontinhos (⋮)</strong> no canto superior direito.</p>
                  <p className="text-slate-300">2. Toque em <strong>"Adicionar à tela inicial"</strong> ou <strong>"Instalar aplicativo"</strong>.</p>
                </div>
                <div className="bg-slate-800 p-3 rounded-xl border border-slate-700 text-xs space-y-1">
                  <div className="font-extrabold text-cyan-400">🍎 iPhone (Safari)</div>
                  <p className="text-slate-300">1. Toque no ícone <strong>Compartilhar</strong> (quadrado com seta).</p>
                  <p className="text-slate-300">2. Selecione <strong>"Adicionar à Tela de Início"</strong>.</p>
                </div>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <h3 className="font-extrabold text-sm text-slate-900">Equipes / Encarregados de Pintura</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ex.: Encarregado 05 — Marcos (Jateamento)"
                  value={novaEquipeNome}
                  onChange={(e) => setNovaEquipeNome(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
                <button
                  onClick={() => {
                    if (!novaEquipeNome.trim()) return;
                    const updated = [...equipesList, novaEquipeNome.trim()];
                    setEquipesList(updated);
                    localStorage.setItem('pintura_azulao_equipes', JSON.stringify(updated));
                    setNovaEquipeNome('');
                    showToast('Equipe adicionada!');
                  }}
                  className="bg-slate-900 text-cyan-400 font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Adicionar
                </button>
              </div>
              <div className="space-y-1.5">
                {equipesList.map((eq, idx) => (
                  <div key={idx} className="text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-700">{eq}</span>
                    <span className="text-[10px] text-emerald-600 font-bold">Ativa</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ==================== MODAL DE APONTAMENTO (METROS OU PERCENTUAL + 4 ETAPAS) ==================== */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-3 my-auto">
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-900 text-cyan-400">
                  Esquema {selectedItem.esquema} • Cor {selectedItem.cor}
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  {selectedItem.tipo === 'EQP' ? 'Equipamento' : `Ø ${selectedItem.dn}" • ${selectedItem.material}`}
                </span>
              </div>
              <h3 className="font-black text-base text-slate-900 mt-1 break-all">{selectedItem.tag}</h3>
              {selectedItem.ral && selectedItem.ral !== '-' && (
                <p className="text-[11px] text-slate-500">Padrão Munsell / RAL: <strong>{selectedItem.ral}</strong></p>
              )}
            </div>

            {/* Comprimento Total (editável caso venha 0 do MTO ou precise ajuste) */}
            <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-700">Comprimento Total (m):</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={compEditInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCompEditInput(val);
                    if (Number(val) <= 0 && entryMode === 'METROS') setEntryMode('PCT');
                  }}
                  className="w-24 bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-black text-center"
                />
                <span className="text-xs font-bold text-slate-500">m</span>
              </div>
            </div>

            {/* Seletor: Metro Linear (m) vs Percentual (%) */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => handleSwitchEntryMode('METROS')}
                className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  entryMode === 'METROS'
                    ? 'bg-slate-900 text-cyan-400 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" /> Por Metro Linear (m)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchEntryMode('PCT')}
                className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                  entryMode === 'PCT'
                    ? 'bg-slate-900 text-cyan-400 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" /> Por Percentual (%)
              </button>
            </div>

            {/* 4 Etapas de Pintura */}
            <div className="space-y-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              {[
                {
                  key: 'trat',
                  label: '1. Tratamento / Jateamento',
                  val: tratVal,
                  setter: setTratVal,
                  pctDisp: modalPreview.pctTrat,
                  mDisp: modalPreview.mTrat,
                },
                {
                  key: 'primer',
                  label: '2. Primer (Fundo)',
                  val: primerVal,
                  setter: setPrimerVal,
                  pctDisp: modalPreview.pctPrimer,
                  mDisp: modalPreview.mPrimer,
                },
                {
                  key: 'inter',
                  label: '3. Intermediário',
                  val: interVal,
                  setter: setInterVal,
                  pctDisp: modalPreview.pctInter,
                  mDisp: modalPreview.mInter,
                },
                {
                  key: 'acab',
                  label: '4. Acabamento',
                  val: acabVal,
                  setter: setAcabVal,
                  pctDisp: modalPreview.pctAcab,
                  mDisp: modalPreview.mAcab,
                },
              ].map((st) => {
                const compNum = Number(compEditInput) || 0;
                const isMetros = entryMode === 'METROS' && compNum > 0;
                const maxVal = isMetros ? compNum : 100;
                return (
                  <div key={st.key} className="bg-white p-2 rounded-xl border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{st.label}</span>
                      <span className="text-[11px] font-black text-cyan-700">
                        {st.pctDisp}% {compNum > 0 ? `(${st.mDisp.toFixed(2)} m)` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={maxVal}
                        value={st.val}
                        onChange={(e) => st.setter(e.target.value)}
                        className="w-24 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-black text-center"
                      />
                      <span className="text-xs font-bold text-slate-500">
                        {isMetros ? `/ ${compNum.toFixed(2)} m` : '%'}
                      </span>

                      <button
                        type="button"
                        onClick={() => st.setter(maxVal)}
                        className="ml-auto px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold"
                      >
                        100% ({isMetros ? `${compNum.toFixed(1)}m` : 'Total'})
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Atalho Concluir 4 Etapas */}
              <button
                type="button"
                onClick={() => {
                  const compNum = Number(compEditInput) || 0;
                  const full = entryMode === 'METROS' && compNum > 0 ? compNum : 100;
                  setTratVal(full);
                  setPrimerVal(full);
                  setInterVal(full);
                  setAcabVal(full);
                }}
                className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-400 text-xs font-extrabold transition"
              >
                ⚡ Concluir as 4 Etapas (100%)
              </button>
            </div>

            {/* Resumo Calculado */}
            <div className="bg-emerald-950 text-white p-3 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-emerald-300 block font-bold">Avanço Geral (4 Etapas)</span>
                <span className="text-xs text-emerald-100">
                  {Number(compEditInput) > 0
                    ? `Equivalente: ${modalPreview.execM.toFixed(2)} m de ${Number(compEditInput).toFixed(2)} m`
                    : 'Média das 4 etapas de pintura'}
                </span>
              </div>
              <span className="text-xl font-black text-cyan-400">{modalPreview.weightedPct}%</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Encarregado / Equipe</label>
                <input
                  type="text"
                  value={teamInput}
                  onChange={(e) => setTeamInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Observação (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ex.: Aguardando secagem / teste..."
                  value={obsInput}
                  onChange={(e) => setObsInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmUpdate}
                className="w-2/3 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs shadow-lg flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> Confirmar Avanço
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL DE RETRABALHO ==================== */}
      {reworkItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl border border-red-200 space-y-4">
            <div>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-red-100 text-red-700">
                Retrabalho / Retoque de Pintura
              </span>
              <h3 className="font-black text-base text-slate-900 mt-1 break-all">{reworkItem.tag}</h3>
              <p className="text-xs text-slate-500">Avanço anterior: <strong>{reworkItem.pct}%</strong></p>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'Tratam. %', val: reworkTrat, set: setReworkTrat },
                { label: 'Primer %', val: reworkPrimer, set: setReworkPrimer },
                { label: 'Interm. %', val: reworkInter, set: setReworkInter },
                { label: 'Acabam. %', val: reworkAcab, set: setReworkAcab },
              ].map((st) => (
                <div key={st.label}>
                  <label className="block text-[10px] font-bold text-slate-700 mb-1 text-center">{st.label}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={st.val}
                    onChange={(e) => st.set(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-1.5 py-2 text-sm font-black text-center"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Motivo Técnico *</label>
              <input
                type="text"
                placeholder="Ex.: Retoque de solda de campo / camada abaixo do especificado..."
                value={reworkReason}
                onChange={(e) => setReworkReason(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReworkItem(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRework}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-extrabold text-xs"
              >
                Confirmar Retrabalho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== BARRA DE NAVEGAÇÃO INFERIOR ==================== */}
      <nav className="fixed bottom-0 inset-x-0 bg-slate-900 text-slate-400 border-t border-slate-800 z-30">
        <div className="max-w-5xl mx-auto grid grid-cols-5">
          {[
            { id: 'campo', label: 'Campo', icon: Paintbrush },
            { id: 'painel', label: 'Painel / PCP', icon: ClipboardList },
            { id: 'novo', label: '+ Novo Item', icon: Plus },
            { id: 'retrabalho', label: 'Retrabalho', icon: RotateCcw },
            { id: 'app', label: 'Instalar App', icon: Smartphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 flex flex-col items-center justify-center gap-1 transition ${
                  active ? 'text-cyan-400 bg-slate-800/70' : 'hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-bold">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
