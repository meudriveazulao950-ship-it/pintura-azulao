import React, { useState, useMemo, useEffect } from 'react';
// Carregador dinâmico de SheetJS (XLSX) via CDN em tempo de execução (evita erro de build no Vite)
async function getXLSX() {
  if (window.XLSX) return window.XLSX;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = () => reject(new Error('Falha ao carregar leitor Excel'));
    document.head.appendChild(script);
  });
}

import {
  Paintbrush, Layers, Calendar, Users, AlertTriangle, CheckCircle2,
  Upload, Download, Search, ClipboardPaste, Plus, Trash2, Sparkles,
  BarChart3, Wrench, ShieldAlert, CheckSquare, Check, RotateCcw, SlidersHorizontal
} from 'lucide-react';
import rawInitialData from './pinturaData.json';

// ============================================================================
// UTILITÁRIOS DE PARSE E HIDRATAÇÃO DOS DADOS REAIS (TUBULAÇÃO + ESTRUTURAS)
// ============================================================================
function hydrateData(compact) {
  const { metadata = {}, tubCols = [], tubRows = [], estCols = [], estRows = [] } = compact || {};
  const tubulacao = tubRows.map((r) => {
    const obj = {};
    tubCols.forEach((c, i) => { obj[c] = r[i]; });
    // Garante rastreamento individual das 4 etapas na tubulação
    const isConcl = obj.status && obj.status.includes('CONCLUÍDO');
    obj.dtTrat = obj.dtTrat || (isConcl || obj.dtFundo ? (obj.dtFundo || '2026-12-01') : '');
    obj.pctTrat = obj.pctTrat ?? (obj.dtTrat ? 100 : 0);
    obj.pctFundo = obj.pctFundo ?? (isConcl || obj.dtFundo ? 100 : 0);
    obj.pctInterm = obj.pctInterm ?? (isConcl || obj.dtInterm ? 100 : 0);
    obj.pctAcab = obj.pctAcab ?? (isConcl || obj.dtAcab ? 100 : 0);
    return obj;
  });

  const estruturas = estRows.map((r) => {
    const obj = {};
    estCols.forEach((c, i) => { obj[c] = r[i]; });
    // Garante compatibilidade com as 4 etapas (Tratamento, Primer, Intermediária, Acabamento)
    obj.dtInterm = obj.dtInterm || '';
    obj.pctInterm = obj.pctInterm ?? (obj.pctAcab >= 100 ? 100 : (obj.pctFundo >= 100 ? 50 : 0));
    return obj;
  });

  return { metadata, tubulacao, estruturas };
}

const fmtNum = (n, dec = 2) =>
  Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const fmtDateBR = (iso) => {
  if (!iso) return '-';
  if (iso.includes('/')) return iso;
  const parts = iso.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

const getIsoWeekLabel = (dateStr) => {
  if (!dateStr) return 'SEM-146';
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d.getTime())) return 'SEM-146';
  const ref = new Date('2026-12-14T12:00:00');
  const diffWeeks = Math.floor((d - ref) / (7 * 24 * 60 * 60 * 1000));
  return `SEM-${146 + diffWeeks}`;
};

// Pesos padrão das 4 etapas de pintura industrial (soma = 100%)
const ETAPAS_CONFIG = [
  { key: 'trat', label: '1. Tratamento / Jato', short: 'Tratamento', peso: 0.30, badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { key: 'fundo', label: '2. Primer (Fundo)', short: 'Primer', peso: 0.25, badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  { key: 'interm', label: '3. Intermediária', short: 'Intermediária', peso: 0.20, badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  { key: 'acab', label: '4. Acabamento', short: 'Acabamento', peso: 0.25, badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
];

const COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#6366f1', '#ec4899', '#14b8a6', '#f97316', '#8b5cf6'];

const DEFAULT_EQUIPES = [
  { id: 'EQ-01', nome: 'Equipe 01 — Tubulação (Tratamento / Primer)', encarregado: 'Chileno', frente: 'Tubulação', pintores: 4, ajudantes: 3, metaDiariaM2: 45, status: 'Ativa' },
  { id: 'EQ-02', nome: 'Equipe 02 — Tubulação (Interm. / Acabamento)', encarregado: 'Raimundo', frente: 'Tubulação', pintores: 4, ajudantes: 2, metaDiariaM2: 50, status: 'Ativa' },
  { id: 'EQ-03', nome: 'Equipe 03 — Estruturas Metálicas (BOP / Pipe Racks)', encarregado: 'Carlos Silva', frente: 'Estrutura Metálica', pintores: 5, ajudantes: 4, metaDiariaM2: 95, status: 'Ativa' },
  { id: 'EQ-04', nome: 'Equipe 04 — Equipamentos & HRSG / GTGs', encarregado: 'Marcos Lima', frente: 'Mecânica', pintores: 4, ajudantes: 3, metaDiariaM2: 75, status: 'Ativa' },
  { id: 'EQ-05', nome: 'Equipe 05 — Retoque & Liberação STH / Qualidade', encarregado: 'André Santos', frente: 'Retoque / STH', pintores: 3, ajudantes: 2, metaDiariaM2: 35, status: 'Ativa' },
];

export default function App() {
  const initialHydrated = useMemo(() => hydrateData(rawInitialData), []);

  const [tubData, setTubData] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_tub_v2');
      return saved ? JSON.parse(saved) : initialHydrated.tubulacao;
    } catch {
      return initialHydrated.tubulacao;
    }
  });

  const [estData, setEstData] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_est_v2');
      return saved ? JSON.parse(saved) : initialHydrated.estruturas;
    } catch {
      return initialHydrated.estruturas;
    }
  });

  const [activeTab, setActiveTab] = useState('lancamento'); // Abre direto no Lançamento de Campo ou Visão Geral
  const [frenteFiltro, setFrenteFiltro] = useState('TODAS');
  const [areaFiltro, setAreaFiltro] = useState('TODAS');
  const [marcoFiltro, setMarcoFiltro] = useState('TODOS');
  const [statusFiltro, setStatusFiltro] = useState('TODOS');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  // Estados específicos da Aba de Lançamento Rápido de Campo
  const [campoBusca, setCampoBusca] = useState('');
  const [campoArea, setCampoArea] = useState('TODAS');
  const [campoFrente, setCampoFrente] = useState('TODAS');
  const [campoApenasPendentes, setCampoApenasPendentes] = useState(true);
  const [campoData, setCampoData] = useState('2026-12-14');
  const [campoEquipe, setCampoEquipe] = useState('Equipe 01 — Tubulação (Tratamento / Primer)');
  const [itemParcialModal, setItemParcialModal] = useState(null); // { item, etapaKey, m2Input }

  // Programação Semanal (Colar Excel + Gerador)
  const [pasteText, setPasteText] = useState('');
  const [progSemana, setProgSemana] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_prog_v2');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [semanaAlvo, setSemanaAlvo] = useState('SEM-146 (14/12 a 20/12/2026)');
  const [equipeProgDefault, setEquipeProgDefault] = useState('Equipe 01 — Tubulação (Tratamento / Primer)');

  // Apontamentos Diários / Semanais (alimentados automaticamente pelo Lançamento de Campo)
  const [apontamentos, setApontamentos] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_apont_v2');
      return saved ? JSON.parse(saved) : [
        { id: 'AP-1', data: '2026-12-14', semana: 'SEM-146', frente: 'Tubulação', area: 'ÁREA 01 - BOP', tag: '00GMA10BR005-001', etapa: '4. Acabamento', m2: 18.45, equipe: 'Equipe 02 — Tubulação (Interm. / Acabamento)', obs: 'Concluído em campo' },
        { id: 'AP-2', data: '2026-12-14', semana: 'SEM-146', frente: 'Estrutura Metálica', area: 'ÁREA 01 - BOP', tag: 'UTE-CM-ED-CI-00570', etapa: '2. Primer (Fundo)', m2: 70.25, equipe: 'Equipe 03 — Estruturas Metálicas (BOP / Pipe Racks)', obs: 'Pipeway / Compressores' },
        { id: 'AP-3', data: '2026-12-14', semana: 'SEM-146', frente: 'Mecânica', area: 'ÁREA 04 - HRSG #21', tag: 'HRSG-21-CASING', etapa: '1. Tratamento / Jato', m2: 64.80, equipe: 'Equipe 04 — Equipamentos & HRSG / GTGs', obs: 'Jateamento abrasivo' },
      ];
    } catch { return []; }
  });

  // Retrabalho / RNC Pintura
  const [retrabalhos, setRetrabalhos] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_retrab_v2');
      return saved ? JSON.parse(saved) : [
        { id: 'RNC-01', data: '2026-12-12', frente: 'Tubulação', area: 'ÁREA 04 - HRSG#21', tag: '20LBA10BR004-002', motivo: 'Dano mecânico pós-montagem / solda de suporte', etapaRefazer: 'Tratamento + Primer + Acabamento', m2: 4.85, equipe: 'Equipe 05 — Retoque & Liberação STH / Qualidade', status: 'Em Execução' },
        { id: 'RNC-02', data: '2026-12-13', frente: 'Estrutura Metálica', area: 'ÁREA 11 - PIPE-RACK MODULARIZADO', tag: 'UTE-CM-ME-SS-00021', motivo: 'Espessura de película seca (EPS) abaixo do especificado (FET-002)', etapaRefazer: 'Demão de Reforço Acabamento', m2: 22.40, equipe: 'Equipe 03 — Estruturas Metálicas (BOP / Pipe Racks)', status: 'Pendente' }
      ];
    } catch { return []; }
  });
  const [novoRetrab, setNovoRetrab] = useState({
    data: '2026-12-14', frente: 'Tubulação', area: 'ÁREA 01 - BOP', tag: '', motivo: 'Dano mecânico / solda em campo', etapaRefazer: 'Tratamento + Primer + Acabamento', m2: '', equipe: 'Equipe 05 — Retoque & Liberação STH / Qualidade', status: 'Pendente'
  });

  // Equipes & Efetivo
  const [equipes, setEquipes] = useState(() => {
    try {
      const saved = localStorage.getItem('paint_equipes_v2');
      return saved ? JSON.parse(saved) : DEFAULT_EQUIPES;
    } catch { return DEFAULT_EQUIPES; }
  });

  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Persistência automática no navegador
  useEffect(() => {
    try {
      localStorage.setItem('paint_tub_v2', JSON.stringify(tubData));
      localStorage.setItem('paint_est_v2', JSON.stringify(estData));
      localStorage.setItem('paint_prog_v2', JSON.stringify(progSemana));
      localStorage.setItem('paint_apont_v2', JSON.stringify(apontamentos));
      localStorage.setItem('paint_retrab_v2', JSON.stringify(retrabalhos));
      localStorage.setItem('paint_equipes_v2', JSON.stringify(equipes));
    } catch {
      // Ignore storage quota warning
    }
  }, [tubData, estData, progSemana, apontamentos, retrabalhos, equipes]);

  // ============================================================================
  // CONSOLIDAÇÃO UNIFICADA DE TODOS OS ITENS (TUBULAÇÃO + ESTRUTURA + MECÂNICA)
  // ============================================================================
  const allItems = useMemo(() => {
    const t = tubData.map((x) => {
      const areaM2 = Number(x.areaM2 || 0);
      const pctTrat = Number(x.pctTrat || 0);
      const pctFundo = Number(x.pctFundo || 0);
      const pctInterm = Number(x.pctInterm || 0);
      const pctAcab = Number(x.pctAcab || 0);
      const pctPond = pctTrat * 0.30 + pctFundo * 0.25 + pctInterm * 0.20 + pctAcab * 0.25;
      const calcReal = Number(((areaM2 * pctPond) / 100).toFixed(3));
      const realizadoM2 = Math.max(Number(x.avancoProdM2 || 0), calcReal);
      const saldoM2 = Math.max(0, Number((areaM2 - realizadoM2).toFixed(3)));

      return {
        id: x.id,
        source: 'tub',
        frente: 'Tubulação',
        area: x.area,
        marco: x.marco || 'N/A',
        prioridade: x.prioridade || 'N/A',
        pasta: x.pasta || '-',
        tag: x.tag,
        descricao: `${x.isometrico} (Spool ${x.spool}) • Ø ${x.diametro} • Esq. ${x.esquema || 'N/A'}`,
        fornecedor: x.fornecedor || 'CONTROLTUB',
        areaM2,
        realizadoM2,
        ctbM2: Number(x.avancoCtbM2 || 0),
        saldoM2,
        pct: areaM2 > 0 ? Math.min(100, (realizadoM2 / areaM2) * 100) : 0,
        status: x.status,
        dtTrat: x.dtTrat || '',
        dtFundo: x.dtFundo || '',
        dtInterm: x.dtInterm || '',
        dtAcab: x.dtAcab || '',
        pctTrat,
        pctFundo,
        pctInterm,
        pctAcab,
        semanaProg: x.semanaProg || '',
        responsavel: x.responsavel || '',
        esquema: x.esquema || 'E1',
      };
    });

    const e = estData.map((x) => {
      const areaM2 = Number(x.areaM2 || 0);
      const pctTrat = Number(x.pctPrep || 0);
      const pctFundo = Number(x.pctFundo || 0);
      const pctInterm = Number(x.pctInterm ?? (x.pctAcab >= 100 ? 100 : 0));
      const pctAcab = Number(x.pctAcab || 0);
      const realizadoM2 = Number(x.avancoPondM2 || 0);
      const saldoM2 = Math.max(0, Number((areaM2 - realizadoM2).toFixed(2)));

      return {
        id: x.id,
        source: 'est',
        frente: x.frente || 'Estrutura Metálica',
        area: x.area,
        marco: x.idP6 || 'N/A',
        prioridade: x.fornecedor || 'N/A',
        pasta: x.idMec || '-',
        tag: x.tag,
        descricao: x.nomePt || x.nomeEn,
        fornecedor: x.fornecedor,
        areaM2,
        realizadoM2,
        ctbM2: realizadoM2,
        saldoM2,
        pct: areaM2 > 0 ? Math.min(100, (realizadoM2 / areaM2) * 100) : 0,
        status: x.status,
        dtTrat: x.dtPrep || '',
        dtFundo: x.dtFundo || '',
        dtInterm: x.dtInterm || '',
        dtAcab: x.dtAcab || '',
        pctTrat,
        pctFundo,
        pctInterm,
        pctAcab,
        semanaProg: x.semanaProg || '',
        responsavel: x.fornecedor || '',
        esquema: `Trat ${pctTrat}% | Primer ${pctFundo}% | Interm ${pctInterm}% | Acab ${pctAcab}%`,
      };
    });

    return [...t, ...e];
  }, [tubData, estData]);

  // ============================================================================
  // FUNÇÃO PRINCIPAL DE LANÇAMENTO DE CAMPO (BAIXA DIRETA NAS 4 ETAPAS)
  // ============================================================================
  const registrarAvancoEtapaCampo = (item, etapaKey, novoPctEtapa) => {
    const etapaInfo = ETAPAS_CONFIG.find((e) => e.key === etapaKey);
    if (!etapaInfo) return;

    const pctAntigo = Number(item[`pct${etapaKey.charAt(0).toUpperCase() + etapaKey.slice(1)}`] || 0);
    const deltaPct = novoPctEtapa - pctAntigo;
    const m2Delta = Number(((item.areaM2 * Math.max(0, deltaPct)) / 100).toFixed(3));

    if (item.source === 'tub') {
      setTubData((prev) =>
        prev.map((row) => {
          if (row.id !== item.id) return row;
          const updated = { ...row };
          if (etapaKey === 'trat') {
            updated.pctTrat = novoPctEtapa;
            updated.dtTrat = novoPctEtapa > 0 ? campoData : '';
          } else if (etapaKey === 'fundo') {
            updated.pctFundo = novoPctEtapa;
            updated.dtFundo = novoPctEtapa > 0 ? campoData : '';
            // Se avançou primer, garante tratamento concluído
            if (novoPctEtapa > 0 && Number(updated.pctTrat || 0) < novoPctEtapa) {
              updated.pctTrat = novoPctEtapa;
              updated.dtTrat = updated.dtTrat || campoData;
            }
          } else if (etapaKey === 'interm') {
            updated.pctInterm = novoPctEtapa;
            updated.dtInterm = novoPctEtapa > 0 ? campoData : '';
            if (novoPctEtapa > 0) {
              if (Number(updated.pctTrat || 0) < novoPctEtapa) { updated.pctTrat = novoPctEtapa; updated.dtTrat = updated.dtTrat || campoData; }
              if (Number(updated.pctFundo || 0) < novoPctEtapa) { updated.pctFundo = novoPctEtapa; updated.dtFundo = updated.dtFundo || campoData; }
            }
          } else if (etapaKey === 'acab') {
            updated.pctAcab = novoPctEtapa;
            updated.dtAcab = novoPctEtapa > 0 ? campoData : '';
            if (novoPctEtapa > 0) {
              if (Number(updated.pctTrat || 0) < novoPctEtapa) { updated.pctTrat = novoPctEtapa; updated.dtTrat = updated.dtTrat || campoData; }
              if (Number(updated.pctFundo || 0) < novoPctEtapa) { updated.pctFundo = novoPctEtapa; updated.dtFundo = updated.dtFundo || campoData; }
              if (Number(updated.pctInterm || 0) < novoPctEtapa) { updated.pctInterm = novoPctEtapa; updated.dtInterm = updated.dtInterm || campoData; }
            }
          }

          const pPond =
            Number(updated.pctTrat || 0) * 0.30 +
            Number(updated.pctFundo || 0) * 0.25 +
            Number(updated.pctInterm || 0) * 0.20 +
            Number(updated.pctAcab || 0) * 0.25;

          const novoReal = Number(((updated.areaM2 * pPond) / 100).toFixed(3));
          updated.avancoProdM2 = novoReal;
          if (Number(updated.pctAcab || 0) >= 100) {
            updated.avancoCtbM2 = updated.areaM2;
            updated.status = 'CONCLUÍDO (CTB)';
          } else if (novoReal > 0) {
            updated.status = 'EM ANDAMENTO';
          } else {
            updated.status = 'PENDENTE';
          }
          updated.saldoM2 = Math.max(0, Number((updated.areaM2 - novoReal).toFixed(3)));
          return updated;
        })
      );
    } else {
      setEstData((prev) =>
        prev.map((row) => {
          if (row.id !== item.id) return row;
          const updated = { ...row };
          if (etapaKey === 'trat') {
            updated.pctPrep = novoPctEtapa;
            updated.dtPrep = novoPctEtapa > 0 ? campoData : '';
          } else if (etapaKey === 'fundo') {
            updated.pctFundo = novoPctEtapa;
            updated.dtFundo = novoPctEtapa > 0 ? campoData : '';
            if (novoPctEtapa > 0 && Number(updated.pctPrep || 0) < novoPctEtapa) {
              updated.pctPrep = novoPctEtapa;
              updated.dtPrep = updated.dtPrep || campoData;
            }
          } else if (etapaKey === 'interm') {
            updated.pctInterm = novoPctEtapa;
            updated.dtInterm = novoPctEtapa > 0 ? campoData : '';
            if (novoPctEtapa > 0) {
              if (Number(updated.pctPrep || 0) < novoPctEtapa) { updated.pctPrep = novoPctEtapa; updated.dtPrep = updated.dtPrep || campoData; }
              if (Number(updated.pctFundo || 0) < novoPctEtapa) { updated.pctFundo = novoPctEtapa; updated.dtFundo = updated.dtFundo || campoData; }
            }
          } else if (etapaKey === 'acab') {
            updated.pctAcab = novoPctEtapa;
            updated.dtAcab = novoPctEtapa > 0 ? campoData : '';
            if (novoPctEtapa > 0) {
              if (Number(updated.pctPrep || 0) < novoPctEtapa) { updated.pctPrep = novoPctEtapa; updated.dtPrep = updated.dtPrep || campoData; }
              if (Number(updated.pctFundo || 0) < novoPctEtapa) { updated.pctFundo = novoPctEtapa; updated.dtFundo = updated.dtFundo || campoData; }
              if (Number(updated.pctInterm || 0) < novoPctEtapa) { updated.pctInterm = novoPctEtapa; updated.dtInterm = updated.dtInterm || campoData; }
            }
          }

          const pPond =
            Number(updated.pctPrep || 0) * 0.30 +
            Number(updated.pctFundo || 0) * 0.25 +
            Number(updated.pctInterm || 0) * 0.20 +
            Number(updated.pctAcab || 0) * 0.25;

          const novoReal = Number(((updated.areaM2 * pPond) / 100).toFixed(2));
          updated.avancoPondM2 = novoReal;
          updated.saldoM2 = Math.max(0, Number((updated.areaM2 - novoReal).toFixed(2)));
          updated.pct = Number(pPond.toFixed(1));
          updated.status = pPond >= 99.9 ? 'CONCLUÍDO' : (pPond > 0 ? 'EM ANDAMENTO' : 'PENDENTE');
          return updated;
        })
      );
    }

    // Registra automaticamente no Diário de Produção (para extração diária e semanal)
    if (deltaPct > 0) {
      const m2EtapaBruto = Number(((item.areaM2 * deltaPct) / 100).toFixed(2));
      const sem = getIsoWeekLabel(campoData);
      setApontamentos((prev) => [
        {
          id: `AP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          data: campoData,
          semana: sem,
          frente: item.frente,
          area: item.area,
          tag: item.tag,
          etapa: etapaInfo.label,
          m2: m2EtapaBruto > 0 ? m2EtapaBruto : m2Delta,
          equipe: campoEquipe,
          obs: `${novoPctEtapa}% concluído na etapa (${fmtDateBR(campoData)})`,
        },
        ...prev,
      ]);
      showToast(`${item.tag}: ${etapaInfo.short} atualizado para ${novoPctEtapa}% (${sem})!`);
    } else {
      showToast(`${item.tag}: ${etapaInfo.short} estornado para ${novoPctEtapa}%.`);
    }
  };

  // Botão rápido "Concluir 100% Todas as Etapas" do spool/item
  const concluirTodasEtapasItem = (item) => {
    registrarAvancoEtapaCampo(item, 'acab', 100);
  };

  // Listas únicas para filtros
  const areasList = useMemo(() => {
    const s = new Set(allItems.map((i) => i.area).filter(Boolean));
    return ['TODAS', ...Array.from(s).sort()];
  }, [allItems]);

  const marcosList = useMemo(() => {
    const s = new Set(allItems.map((i) => i.marco).filter(Boolean));
    return ['TODOS', ...Array.from(s).sort()];
  }, [allItems]);

  // Lista filtrada para a aba Lançamento de Campo
  const campoItemsFiltrados = useMemo(() => {
    const q = campoBusca.trim().toLowerCase();
    return allItems.filter((item) => {
      if (campoFrente !== 'TODAS' && item.frente !== campoFrente) return false;
      if (campoArea !== 'TODAS' && item.area !== campoArea) return false;
      if (campoApenasPendentes && item.pctAcab >= 100) return false;
      if (q) {
        const hay = `${item.tag} ${item.descricao} ${item.area} ${item.pasta} ${item.marco}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, campoFrente, campoArea, campoApenasPendentes, campoBusca]);

  // Itens filtrados para a Base Unificada
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allItems.filter((item) => {
      if (frenteFiltro !== 'TODAS' && item.frente !== frenteFiltro) return false;
      if (areaFiltro !== 'TODAS' && item.area !== areaFiltro) return false;
      if (marcoFiltro !== 'TODOS' && item.marco !== marcoFiltro) return false;
      if (statusFiltro !== 'TODOS') {
        if (statusFiltro === 'CONCLUÍDO' && !item.status.includes('CONCLUÍDO')) return false;
        if (statusFiltro === 'EM ANDAMENTO' && item.status !== 'EM ANDAMENTO') return false;
        if (statusFiltro === 'PENDENTE' && item.status !== 'PENDENTE') return false;
      }
      if (q) {
        const hay = `${item.tag} ${item.descricao} ${item.area} ${item.pasta} ${item.marco} ${item.fornecedor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, frenteFiltro, areaFiltro, marcoFiltro, statusFiltro, searchTerm]);

  // KPIs Consolidados (reagem em tempo real aos lançamentos de campo!)
  const kpis = useMemo(() => {
    const tubItems = allItems.filter((x) => x.frente === 'Tubulação');
    const estItems = allItems.filter((x) => x.frente === 'Estrutura Metálica');
    const mecItems = allItems.filter((x) => x.frente !== 'Tubulação' && x.frente !== 'Estrutura Metálica');

    const tubEscopo = tubItems.reduce((a, b) => a + b.areaM2, 0);
    const tubProd = tubItems.reduce((a, b) => a + b.realizadoM2, 0);
    const tubCtb = tubItems.reduce((a, b) => a + b.ctbM2, 0);

    const estEscopo = estItems.reduce((a, b) => a + b.areaM2, 0);
    const estReal = estItems.reduce((a, b) => a + b.realizadoM2, 0);

    const mecEscopo = mecItems.reduce((a, b) => a + b.areaM2, 0);
    const mecReal = mecItems.reduce((a, b) => a + b.realizadoM2, 0);

    const totalEscopo = tubEscopo + estEscopo + mecEscopo;
    const totalReal = tubProd + estReal + mecReal;
    const totalSaldo = Math.max(0, totalEscopo - totalReal);
    const pctGeral = totalEscopo > 0 ? (totalReal / totalEscopo) * 100 : 0;

    // Totais por etapa (m² equivalentes executados na planta)
    const m2Trat = allItems.reduce((a, b) => a + (b.areaM2 * b.pctTrat) / 100, 0);
    const m2Fundo = allItems.reduce((a, b) => a + (b.areaM2 * b.pctFundo) / 100, 0);
    const m2Interm = allItems.reduce((a, b) => a + (b.areaM2 * b.pctInterm) / 100, 0);
    const m2Acab = allItems.reduce((a, b) => a + (b.areaM2 * b.pctAcab) / 100, 0);

    const totalRetrabalhoM2 = retrabalhos.reduce((a, b) => a + Number(b.m2 || 0), 0);

    return {
      tubEscopo, tubProd, tubCtb, tubSaldo: Math.max(0, tubEscopo - tubProd),
      estEscopo, estReal, estSaldo: Math.max(0, estEscopo - estReal),
      mecEscopo, mecReal, mecSaldo: Math.max(0, mecEscopo - mecReal),
      totalEscopo, totalReal, totalSaldo, pctGeral,
      m2Trat, m2Fundo, m2Interm, m2Acab,
      totalRetrabalhoM2,
    };
  }, [allItems, retrabalhos]);

  // Gráficos do Dashboard
  const chartPorArea = useMemo(() => {
    const map = {};
    allItems.forEach((it) => {
      const k = it.area.replace(/^ÁREA\s+\d+\s*-\s*/i, '').slice(0, 22);
      if (!map[k]) map[k] = { area: k, Previsto: 0, Realizado: 0, Saldo: 0 };
      map[k].Previsto += it.areaM2;
      map[k].Realizado += it.realizadoM2;
      map[k].Saldo += it.saldoM2;
    });
    return Object.values(map)
      .sort((a, b) => b.Previsto - a.Previsto)
      .slice(0, 12)
      .map((x) => ({
        ...x,
        Previsto: Number(x.Previsto.toFixed(1)),
        Realizado: Number(x.Realizado.toFixed(1)),
        Saldo: Number(x.Saldo.toFixed(1)),
      }));
  }, [allItems]);

  const chartFrentes = useMemo(() => [
    { name: 'Tubulação (Produção)', Previsto: Number(kpis.tubEscopo.toFixed(1)), Realizado: Number(kpis.tubProd.toFixed(1)), Saldo: Number(kpis.tubSaldo.toFixed(1)) },
    { name: 'Estrutura Metálica', Previsto: Number(kpis.estEscopo.toFixed(1)), Realizado: Number(kpis.estReal.toFixed(1)), Saldo: Number(kpis.estSaldo.toFixed(1)) },
    { name: 'Equipamentos / Mecânica', Previsto: Number(kpis.mecEscopo.toFixed(1)), Realizado: Number(kpis.mecReal.toFixed(1)), Saldo: Number(kpis.mecSaldo.toFixed(1)) },
  ], [kpis]);

  // ============================================================================
  // IMPORTAÇÃO DE EXCEL (.XLSX) DIRETO DO CONTROL-TUB OU ESTRUTURAS
  // ============================================================================
  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await getXLSX();
        const wb = XLSX.read(evt.target.result, { type: 'binary', cellDates: true });
        if (wb.SheetNames.includes('BASE PINTURA')) {
          const ws = wb.Sheets['BASE PINTURA'];
          const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
          const parsed = [];
          for (let r = 8; r < rows.length; r++) {
            const row = rows[r];
            if (!row || (!row[1] && !row[16])) continue;
            const nec = String(row[108] || '').trim().toUpperCase();
            const areaPint = Number(row[100] || 0);
            if (nec !== 'SIM' && areaPint <= 0) continue;
            const avAcab = Number(row[101] || 0);
            const avProd = Number(row[103] || 0);
            const saldo = typeof row[104] === 'number' ? row[104] : Math.max(0, areaPint - Math.max(avAcab, avProd));
            const fmtD = (v) => v instanceof Date ? v.toISOString().slice(0, 10) : (v ? String(v).slice(0, 10) : '');
            const isConcl = avAcab >= areaPint * 0.99 && areaPint > 0;
            let status = 'PENDENTE';
            if (isConcl) status = 'CONCLUÍDO (CTB)';
            else if (avProd >= areaPint * 0.99 && areaPint > 0) status = 'CONCLUÍDO (PROD)';
            else if (row[59] || row[55] || avProd > 0) status = 'EM ANDAMENTO';

            const dtF = fmtD(row[55]);
            const dtI = fmtD(row[59]);
            const dtA = fmtD(row[63]);

            parsed.push({
              id: `TUB-${r + 1}`,
              frente: 'Tubulação',
              area: String(row[12] || 'SEM ÁREA').trim(),
              marco: String(row[97] || row[4] || 'N/A').trim(),
              prioridade: String(row[4] || 'N/A').trim(),
              pasta: String(row[7] || '').trim(),
              kks: String(row[11] || '').trim(),
              tag: String(row[16] || '').trim(),
              linha: String(row[17] || '').trim(),
              isometrico: String(row[18] || '').trim(),
              spool: String(row[19] || '').trim(),
              diametro: String(row[25] || '').trim(),
              material: String(row[28] || '').trim(),
              esquema: String(row[32] || '').replace('.', '').trim(),
              fornecedor: String(row[40] || 'CONTROLTUB').trim(),
              situacaoMont: String(row[96] || '').trim(),
              dtTeste: fmtD(row[105]),
              dtTrat: dtF || (isConcl ? '2026-12-01' : ''),
              dtFundo: dtF,
              dtInterm: dtI,
              dtAcab: dtA,
              pctTrat: (isConcl || dtF) ? 100 : 0,
              pctFundo: (isConcl || dtF) ? 100 : 0,
              pctInterm: (isConcl || dtI) ? 100 : 0,
              pctAcab: (isConcl || dtA) ? 100 : 0,
              areaM2: Number(areaPint.toFixed(3)),
              avancoCtbM2: Number(avAcab.toFixed(3)),
              avancoProdM2: Number(avProd.toFixed(3)),
              saldoM2: Number(saldo.toFixed(3)),
              status,
              semanaProg: row[111] && row[111] !== 'N/A' ? String(row[111]).trim() : '',
              responsavel: row[114] && row[114] !== 'N/A' ? String(row[114]).trim() : '',
              retrabalho: String(row[54] || 'NÃO').trim(),
            });
          }
          setTubData(parsed);
          showToast(`Base Tubulação atualizada: ${parsed.length} spools carregados!`);
        } else if (wb.SheetNames.includes('Pintura')) {
          const ws = wb.Sheets['Pintura'];
          const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
          const parsedEst = [];
          for (let r = 18; r < rows.length; r++) {
            const row = rows[r];
            if (!row || (!row[9] && !row[12])) continue;
            const areaM2 = Number(row[12] || 0);
            const avPond = Number(row[33] || 0);
            const saldoM2 = typeof row[34] === 'number' ? row[34] : Math.max(0, areaM2 - avPond);
            const pct = Number(row[35] || 0) * 100;
            const fmtD = (v) => v instanceof Date ? v.toISOString().slice(0, 10) : (v ? String(v).slice(0, 10) : '');
            const pctF = Number((Number(row[24] || 0) * 100).toFixed(1));
            const pctA = Number((Number(row[30] || 0) * 100).toFixed(1));
            parsedEst.push({
              id: `EST-${r + 1}`,
              frente: String(row[7] || 'Estrutura Metálica').trim(),
              idP6: String(row[3] || row[2] || '').trim(),
              idMec: String(row[8] || '').trim(),
              tag: String(row[4] || row[8] || `ITEM-${r - 17}`).trim(),
              area: String(row[5] || 'SEM ÁREA').trim(),
              fornecedor: String(row[6] || '').trim(),
              nomeEn: String(row[9] || '').trim(),
              nomePt: String(row[10] || row[9] || '').trim(),
              pesoT: Number(row[11] || 0),
              areaM2: Number(areaM2.toFixed(2)),
              dtPrep: fmtD(row[15]),
              pctPrep: Number((Number(row[18] || 0) * 100).toFixed(1)),
              dtFundo: fmtD(row[21]),
              pctFundo: pctF,
              dtInterm: fmtD(row[21]),
              pctInterm: pctA >= 100 ? 100 : (pctF >= 100 ? 50 : 0),
              dtAcab: fmtD(row[27]),
              pctAcab: pctA,
              avancoPondM2: Number(avPond.toFixed(2)),
              saldoM2: Number(saldoM2.toFixed(2)),
              pct: Number(pct.toFixed(1)),
              status: pct >= 99.9 ? 'CONCLUÍDO' : (pct > 0 ? 'EM ANDAMENTO' : 'PENDENTE'),
              semanaProg: String(row[36] || '').trim(),
            });
          }
          setEstData(parsedEst);
          showToast(`Base Estruturas & Equipamentos atualizada: ${parsedEst.length} itens carregados!`);
        } else {
          showToast('Planilha não reconhecida. Envie a base ControlTub (aba BASE PINTURA) ou Estruturas (aba Pintura).', 'error');
        }
      } catch (err) {
        showToast('Erro ao ler planilha Excel: ' + err.message, 'error');
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  // ============================================================================
  // PROCESSADOR DE COLAGEM DE PROGRAMAÇÃO EXCEL -> PROGRAMAÇÃO SEMANAL
  // ============================================================================
  const handleProcessarColagemExcel = () => {
    if (!pasteText.trim()) {
      showToast('Cole as linhas copiadas do Excel antes de processar.', 'error');
      return;
    }
    const lines = pasteText.trim().split(/\r?\n/).filter((l) => l.trim());
    const lookupMap = new Map();
    allItems.forEach((it) => {
      if (it.tag) lookupMap.set(it.tag.toUpperCase(), it);
      if (it.pasta && it.pasta !== '-') lookupMap.set(it.pasta.toUpperCase(), it);
    });

    const novosItens = [];
    lines.forEach((line, idx) => {
      const cols = line.split('\t').map((c) => c.trim());
      let matched = null;
      let rawTag = cols[0] || `ITEM-${idx + 1}`;
      for (const c of cols) {
        const up = c.toUpperCase();
        if (lookupMap.has(up)) {
          matched = lookupMap.get(up);
          rawTag = c;
          break;
        }
      }
      let parsedM2 = matched ? (matched.saldoM2 > 0 ? matched.saldoM2 : matched.areaM2) : 0;
      for (let i = 1; i < cols.length; i++) {
        const num = parseFloat(cols[i].replace(/\./g, '').replace(',', '.'));
        if (!isNaN(num) && num > 0 && num < 50000) {
          parsedM2 = num;
          break;
        }
      }

      novosItens.push({
        id: `PRG-${Date.now()}-${idx}`,
        semana: semanaAlvo,
        frente: matched ? matched.frente : (cols[1] || 'Tubulação'),
        area: matched ? matched.area : (cols[2] || 'ÁREA A DEFINIR'),
        tag: rawTag,
        descricao: matched ? matched.descricao : (cols.slice(1).join(' | ') || 'Item importado via Excel'),
        esquema: matched ? matched.esquema : '-',
        etapaProg: cols.find((c) => /trat|jato|primer|fundo|interm|acab|retoque/i.test(c)) || 'Tratamento + Primer + Acab.',
        m2Prog: Number(parsedM2.toFixed(2)),
        equipe: equipeProgDefault,
        status: 'Programado',
      });
    });

    setProgSemana((prev) => [...novosItens, ...prev]);
    setPasteText('');
    showToast(`${novosItens.length} itens adicionados à Programação Semanal (${semanaAlvo})!`);
  };

  // Exportar Programação Semanal (.xlsx)
  const handleExportarProgExcel = async () => {
    if (progSemana.length === 0) {
      showToast('Não há itens na programação semanal para exportar.', 'error');
      return;
    }
    const wsData = progSemana.map((p, i) => ({
      'Item': i + 1,
      'Semana': p.semana,
      'Frente': p.frente,
      'Área': p.area,
      'TAG / Spool': p.tag,
      'Descrição / Isométrico': p.descricao,
      'Esquema Pintura': p.esquema,
      'Etapa Programada': p.etapaProg,
      'Área Programada (m²)': p.m2Prog,
      'Equipe Responsável': p.equipe,
      'Status': p.status,
    }));
    try {
      const XLSX = await getXLSX();
      const ws = XLSX.utils.json_to_sheet(wsData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Programacao_Semanal');
      XLSX.writeFile(wb, `Programacao_Semanal_Pintura_${semanaAlvo.slice(0, 7)}.xlsx`);
      showToast('Planilha de Programação Semanal exportada com sucesso!');
    } catch {
      const headers = Object.keys(wsData[0]);
      const csv = '\uFEFF' + [headers.join(';'), ...wsData.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Programacao_Semanal_Pintura_${semanaAlvo.slice(0, 7)}.csv`;
      a.click();
      showToast('Planilha CSV exportada com sucesso!');
    }
  };

  // Exportar Extração do Avanço Diário e Semanal + Posição Consolidada (.xlsx)
  const handleExportarAvancoExcel = async () => {
    const wsDiario = apontamentos.map((a, i) => ({
      'Item': i + 1,
      'Data': fmtDateBR(a.data),
      'Semana': a.semana,
      'Frente': a.frente,
      'Área': a.area,
      'TAG / Spool': a.tag,
      'Etapa Executada': a.etapa,
      'Avanço Etapa (m²)': Number(a.m2),
      'Equipe': a.equipe,
      'Observações': a.obs,
    }));
    const wsBase = allItems.filter((x) => x.realizadoM2 > 0).map((it) => ({
      'Frente': it.frente,
      'Área': it.area,
      'TAG / Spool': it.tag,
      'Descrição': it.descricao,
      'Área Total (m²)': it.areaM2,
      'Tratamento (%)': it.pctTrat,
      'Primer (%)': it.pctFundo,
      'Intermediária (%)': it.pctInterm,
      'Acabamento (%)': it.pctAcab,
      'Avanço Ponderado (m²)': it.realizadoM2,
      'Saldo (m²)': it.saldoM2,
      'Status': it.status,
    }));
    try {
      const XLSX = await getXLSX();
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wsDiario.length ? wsDiario : [{ Info: 'Sem apontamentos' }]), 'Avanco_Diario_Semanal');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wsBase), 'Posicao_Etapas_Campo');
      XLSX.writeFile(wb, `Extracao_Avanco_Pintura_UTE_Azulao.xlsx`);
      showToast('Extração de Avanço Diário/Semanal e Posição por Etapas exportada!');
    } catch {
      const headers = Object.keys(wsDiario[0] || { Info: '' });
      const csv = '\uFEFF' + [headers.join(';'), ...wsDiario.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Extracao_Avanco_Pintura_UTE_Azulao.csv`;
      a.click();
      showToast('Extração CSV exportada!');
    }
  };

  // Adicionar Retrabalho
  const handleAddRetrabalho = (e) => {
    e.preventDefault();
    const valM2 = parseFloat(String(novoRetrab.m2).replace(',', '.'));
    if (!novoRetrab.tag.trim() || isNaN(valM2) || valM2 <= 0) {
      showToast('Informe a TAG/Spool e a área (m²) de retrabalho.', 'error');
      return;
    }
    setRetrabalhos((prev) => [{
      id: `RNC-${String(prev.length + 1).padStart(2, '0')}`,
      ...novoRetrab,
      m2: Number(valM2.toFixed(2)),
    }, ...prev]);
    setNovoRetrab({ ...novoRetrab, tag: '', m2: '' });
    showToast('Registro de retrabalho adicionado!');
  };

  // Resumo Semanal de Avanço extraído por Etapa
  const resumoSemanalApont = useMemo(() => {
    const map = {};
    apontamentos.forEach((a) => {
      const k = a.semana || 'SEM-146';
      if (!map[k]) map[k] = { semana: k, tratM2: 0, fundoM2: 0, intermM2: 0, acabM2: 0, totalM2: 0, registros: 0 };
      const et = (a.etapa || '').toLowerCase();
      if (et.includes('trat') || et.includes('jato')) map[k].tratM2 += Number(a.m2 || 0);
      else if (et.includes('primer') || et.includes('fundo')) map[k].fundoM2 += Number(a.m2 || 0);
      else if (et.includes('interm')) map[k].intermM2 += Number(a.m2 || 0);
      else map[k].acabM2 += Number(a.m2 || 0);
      map[k].totalM2 += Number(a.m2 || 0);
      map[k].registros += 1;
    });
    return Object.values(map).sort((a, b) => b.semana.localeCompare(a.semana));
  }, [apontamentos]);

  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, page]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-2.5 text-sm font-medium transition-all ${
          toast.type === 'error'
            ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
            : 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
        }`}>
          {toast.type === 'error' ? <AlertTriangle className="w-4 h-4 text-rose-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          {toast.msg}
        </div>
      )}

      {/* MODAL PARA AVANÇO PARCIAL (ESTRUTURAS / EQUIPAMENTOS GRANDES) */}
      {itemParcialModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div>
              <span className="text-xs font-mono text-sky-400">{itemParcialModal.item.tag}</span>
              <h3 className="text-base font-bold text-white mt-0.5">
                Avanço Parcial — {ETAPAS_CONFIG.find((e) => e.key === itemParcialModal.etapaKey)?.label}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Área total do item: <strong className="text-white">{fmtNum(itemParcialModal.item.areaM2)} m²</strong>
              </p>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Percentual concluído desta etapa (%)</label>
              <div className="flex gap-2 mb-2">
                {[0, 25, 50, 75, 100].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setItemParcialModal({ ...itemParcialModal, pctInput: p })}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border ${
                      Number(itemParcialModal.pctInput) === p
                        ? 'bg-sky-600 border-sky-400 text-white'
                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={itemParcialModal.pctInput}
                onChange={(e) => setItemParcialModal({ ...itemParcialModal, pctInput: Math.min(100, Math.max(0, Number(e.target.value))) })}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-bold text-white"
              />
              <p className="text-xs text-emerald-400 mt-1.5">
                Equivalente a <strong>{fmtNum((itemParcialModal.item.areaM2 * Number(itemParcialModal.pctInput || 0)) / 100)} m²</strong> nesta etapa.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemParcialModal(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  registrarAvancoEtapaCampo(itemParcialModal.item, itemParcialModal.etapaKey, Number(itemParcialModal.pctInput || 0));
                  setItemParcialModal(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
              >
                Confirmar Avanço
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP HEADER */}
      <header className="bg-slate-900/90 backdrop-blur border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/20">
              <Paintbrush className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">PaintTrack Field — Pintura Industrial</h1>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30">
                  UTE Azulão 950 MW
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Elecnor • Tubulação (5.686 spools) + Estruturas & Equipamentos (392 itens) • Avanço Geral: <strong className="text-emerald-400">{fmtNum(kpis.pctGeral, 1)}%</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition">
              <Upload className="w-4 h-4 text-sky-400" />
              Importar Excel (.xlsx)
              <input type="file" accept=".xlsx,.xls" onChange={handleExcelUpload} className="hidden" />
            </label>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div className="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto border-t border-slate-800/80">
          {[
            { id: 'lancamento', label: 'Lançamento de Campo (4 Etapas)', icon: Paintbrush },
            { id: 'dashboard', label: 'Visão Geral & KPIs', icon: BarChart3 },
            { id: 'base', label: `Base Unificada (${allItems.length})`, icon: Layers },
            { id: 'programacao', label: `Programação Semanal (${progSemana.length})`, icon: Calendar },
            { id: 'avanco', label: `Avanço Diário & Semanal (${apontamentos.length})`, icon: CheckSquare },
            { id: 'retrabalho', label: `Retrabalho & RNC (${retrabalhos.length})`, icon: ShieldAlert },
            { id: 'equipes', label: `Equipes & Efetivo (${equipes.length})`, icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition ${
                  active
                    ? 'border-sky-400 text-sky-400 bg-sky-500/5'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* ===================================================================== */}
        {/* ABA 0: LANÇAMENTO RÁPIDO DE CAMPO (4 ETAPAS COM 1 CLIQUE)             */}
        {/* ===================================================================== */}
        {activeTab === 'lancamento' && (
          <div className="space-y-5">
            {/* BARRA DE CONTEXTO DO TURNO / ENCARREGADO */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Paintbrush className="w-5 h-5 text-sky-400" />
                    Apontamento Rápido de Campo — Tratamento, Primer, Intermediária e Acabamento
                  </h2>
                  <p className="text-xs text-slate-400">
                    Selecione a <strong>Data</strong> e a <strong>Equipe</strong> abaixo e clique diretamente nas etapas concluídas de cada Spool, Estrutura ou Equipamento. O sistema dá baixa automática na Base Unificada, recalcula os KPIs e alimenta o Diário Semanal!
                  </p>
                </div>
                <button
                  onClick={handleExportarAvancoExcel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow"
                >
                  <Download className="w-4 h-4" />
                  Extrair Avanço (.xlsx)
                </button>
              </div>

              {/* CONTROLES DO TURNO E FILTROS DE CAMPO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-sky-400 mb-1">DATA DO APONTAMENTO</label>
                  <input
                    type="date"
                    value={campoData}
                    onChange={(e) => setCampoData(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-semibold"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-sky-400 mb-1">EQUIPE / ENCARREGADO EXECUTOR</label>
                  <select
                    value={campoEquipe}
                    onChange={(e) => setCampoEquipe(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-semibold"
                  >
                    {equipes.map((eq) => (
                      <option key={eq.id} value={eq.nome}>
                        {eq.nome} (Enc.: {eq.encarregado})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">DISCIPLINA</label>
                  <select
                    value={campoFrente}
                    onChange={(e) => setCampoFrente(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value="TODAS">Todas as Frentes</option>
                    <option value="Tubulação">Tubulação</option>
                    <option value="Estrutura Metálica">Estrutura Metálica</option>
                    <option value="Mecânica">Equipamentos / Mecânica</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">ÁREA DA PLANTA</label>
                  <select
                    value={campoArea}
                    onChange={(e) => setCampoArea(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    {areasList.map((a) => (
                      <option key={a} value={a}>{a === 'TODAS' ? 'Todas as Áreas' : a}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* BUSCA POR TAG / ISOMÉTRICO / PASTA */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[260px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Digite o TAG do Spool, Isométrico, Pasta STH ou Equipamento para lançar..."
                    value={campoBusca}
                    onChange={(e) => setCampoBusca(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none bg-slate-950 px-3 py-2 rounded-lg border border-slate-800">
                  <input
                    type="checkbox"
                    checked={campoApenasPendentes}
                    onChange={(e) => setCampoApenasPendentes(e.target.checked)}
                    className="rounded border-slate-600 text-sky-500 focus:ring-0"
                  />
                  Mostrar apenas pendentes / em andamento ({campoItemsFiltrados.length})
                </label>
              </div>
            </div>

            {/* CARDS INTERATIVOS DE CAMPO (4 ETAPAS POR ITEM) */}
            <div className="space-y-3">
              {campoItemsFiltrados.slice(0, 40).map((item) => (
                <div
                  key={item.id}
                  className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 transition"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.frente === 'Tubulação' ? 'bg-sky-500/15 text-sky-400' :
                          item.frente === 'Estrutura Metálica' ? 'bg-indigo-500/15 text-indigo-400' :
                          'bg-amber-500/15 text-amber-400'
                        }`}>
                          {item.frente}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">{item.area}</span>
                        {item.pasta && item.pasta !== '-' && (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {item.pasta}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-white">{item.tag}</span>
                        <span className="text-xs text-slate-400">— {item.descricao}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">Área Total: <strong className="text-white">{fmtNum(item.areaM2)} m²</strong></div>
                        <div className="text-xs font-bold text-emerald-400">
                          Avanço Geral: {fmtNum(item.pct, 1)}% ({fmtNum(item.realizadoM2)} m²)
                        </div>
                      </div>

                      {item.pctAcab < 100 && (
                        <button
                          type="button"
                          onClick={() => concluirTodasEtapasItem(item)}
                          className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-bold transition whitespace-nowrap"
                          title="Marca Tratamento, Primer, Intermediária e Acabamento como 100% concluídos"
                        >
                          Concluir 100%
                        </button>
                      )}
                    </div>
                  </div>

                  {/* GRID DAS 4 ETAPAS DE PINTURA */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3">
                    {ETAPAS_CONFIG.map((et) => {
                      const propPct = `pct${et.key.charAt(0).toUpperCase() + et.key.slice(1)}`;
                      const propDt = `dt${et.key.charAt(0).toUpperCase() + et.key.slice(1)}`;
                      const valPct = Number(item[propPct] || 0);
                      const valDt = item[propDt] || '';
                      const isDone = valPct >= 100;
                      const isPartial = valPct > 0 && valPct < 100;

                      return (
                        <div
                          key={et.key}
                          className={`rounded-xl p-3 border transition flex flex-col justify-between gap-2 ${
                            isDone
                              ? 'bg-emerald-950/30 border-emerald-500/40'
                              : isPartial
                              ? 'bg-sky-950/30 border-sky-500/40'
                              : 'bg-slate-950 border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-200">{et.label}</span>
                            <span className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded ${
                              isDone ? 'bg-emerald-500/20 text-emerald-300' :
                              isPartial ? 'bg-sky-500/20 text-sky-300' :
                              'bg-slate-800 text-slate-400'
                            }`}>
                              {fmtNum(valPct, 0)}%
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-400 flex items-center justify-between">
                            <span>{fmtNum((item.areaM2 * valPct) / 100)} / {fmtNum(item.areaM2)} m²</span>
                            {valDt && <span className="text-slate-300">{fmtDateBR(valDt)}</span>}
                          </div>

                          <div className="flex items-center gap-1.5 pt-1">
                            {!isDone ? (
                              <button
                                type="button"
                                onClick={() => registrarAvancoEtapaCampo(item, et.key, 100)}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold transition"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Marcar 100%
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => registrarAvancoEtapaCampo(item, et.key, 0)}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-300 hover:text-rose-200 text-[11px] font-semibold transition"
                                title="Estornar etapa"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Concluído (Estornar)
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setItemParcialModal({ item, etapaKey: et.key, pctInput: valPct || 50 })}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                              title="Lançar % Parcial"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {campoItemsFiltrados.length > 40 && (
                <div className="text-center py-3 text-xs text-slate-400 bg-slate-900/60 rounded-xl border border-slate-800">
                  Mostrando os primeiros 40 itens de {campoItemsFiltrados.length.toLocaleString('pt-BR')}. Use a busca acima pelo <strong>TAG / Isométrico / Pasta</strong> para localizar qualquer item instantaneamente.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ABA 1: VISÃO GERAL & KPIS                                             */}
        {/* ===================================================================== */}
        {activeTab === 'dashboard' && (
          <>
            {/* KPI CARDS PRINCIPAIS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>ESCOPO TOTAL PINTURA (UTE)</span>
                  <Layers className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-bold text-white">{fmtNum(kpis.totalEscopo)} m²</div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-emerald-400 font-semibold">Real: {fmtNum(kpis.totalReal)} m² ({fmtNum(kpis.pctGeral, 1)}%)</span>
                  <span className="text-amber-400">Saldo: {fmtNum(kpis.totalSaldo)} m²</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                  <div className="h-full bg-sky-500 rounded-full" style={{ width: `${Math.min(100, kpis.pctGeral)}%` }} />
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>TUBULAÇÃO (PRODUÇÃO vs CTB)</span>
                  <Wrench className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold text-white">{fmtNum(kpis.tubEscopo)} m²</div>
                <div className="mt-2 space-y-0.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-emerald-400">Avanço Produção:</span>
                    <span className="font-semibold text-emerald-300">{fmtNum(kpis.tubProd)} m² ({fmtNum((kpis.tubProd / (kpis.tubEscopo || 1)) * 100, 1)}%)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sky-400">Avanço CTB (Acab.):</span>
                    <span className="font-semibold text-sky-300">{fmtNum(kpis.tubCtb)} m² ({fmtNum((kpis.tubCtb / (kpis.tubEscopo || 1)) * 100, 1)}%)</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>ESTRUTURAS & EQUIPAMENTOS</span>
                  <Paintbrush className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-bold text-white">{fmtNum(kpis.estEscopo + kpis.mecEscopo)} m²</div>
                <div className="mt-2 space-y-0.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Estruturas Metálicas:</span>
                    <span className="font-semibold text-emerald-400">{fmtNum(kpis.estReal)} / {fmtNum(kpis.estEscopo)} m²</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Equipamentos / Mec.:</span>
                    <span className="font-semibold text-amber-400">{fmtNum(kpis.mecReal)} / {fmtNum(kpis.mecEscopo)} m²</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>RETRABALHO & EFETIVO CAMPO</span>
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                </div>
                <div className="text-2xl font-bold text-rose-400">{fmtNum(kpis.totalRetrabalhoM2)} m²</div>
                <div className="mt-2 space-y-0.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">RNCs Abertas / Ativas:</span>
                    <span className="font-semibold text-rose-300">{retrabalhos.filter((r) => r.status !== 'Concluído').length} ocorrências</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Efetivo Mobilizado:</span>
                    <span className="font-semibold text-sky-300">
                      {equipes.reduce((a, b) => a + Number(b.pintores || 0) + Number(b.ajudantes || 0), 0)} colaboradores
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* BARRA DE PROGRESSO DAS 4 ETAPAS NA PLANTA */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-white mb-1">Avanço Acumulado por Etapa de Pintura (Toda a Planta)</h2>
              <p className="text-xs text-slate-400 mb-4">Evolução consolidada das 4 etapas executivas sobre o escopo total de {fmtNum(kpis.totalEscopo)} m²</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: '1. Tratamento / Jato', val: kpis.m2Trat, color: 'bg-amber-500', text: 'text-amber-400' },
                  { label: '2. Primer (Fundo)', val: kpis.m2Fundo, color: 'bg-sky-500', text: 'text-sky-400' },
                  { label: '3. Intermediária', val: kpis.m2Interm, color: 'bg-indigo-500', text: 'text-indigo-400' },
                  { label: '4. Acabamento', val: kpis.m2Acab, color: 'bg-emerald-500', text: 'text-emerald-400' },
                ].map((st) => {
                  const p = kpis.totalEscopo > 0 ? Math.min(100, (st.val / kpis.totalEscopo) * 100) : 0;
                  return (
                    <div key={st.label} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-200">{st.label}</span>
                        <span className={`font-bold ${st.text}`}>{fmtNum(p, 1)}%</span>
                      </div>
                      <div className="text-lg font-bold text-white">{fmtNum(st.val, 0)} m²</div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div className={`h-full ${st.color}`} style={{ width: `${p}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CHARTS NATIVOS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-white mb-0.5">Avanço Físico por Área (m² Realizado vs. Saldo)</h2>
                    <p className="text-xs text-slate-400">Top 12 áreas em volume de pintura (Tubulação + Estruturas + Equipamentos)</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Realizado
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-400 font-medium">
                      <span className="w-2.5 h-2.5 rounded-sm bg-slate-700 inline-block" /> Saldo
                    </span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {chartPorArea.map((item) => {
                    const pct = item.Previsto > 0 ? Math.min(100, (item.Realizado / item.Previsto) * 100) : 0;
                    return (
                      <div key={item.area} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200 truncate max-w-[48%]">{item.area}</span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            <strong className="text-emerald-400">{fmtNum(item.Realizado, 1)}</strong> / {fmtNum(item.Previsto, 1)} m² ({fmtNum(pct, 1)}%)
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden flex">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white mb-0.5">Distribuição por Disciplina / Frente</h2>
                  <p className="text-xs text-slate-400 mb-4">Comparativo de escopo, realizado e saldo (m²)</p>
                  {(() => {
                    const total = chartFrentes.reduce((s, x) => s + x.Previsto, 0) || 1;
                    let acc = 0;
                    const r = 56;
                    const c = 2 * Math.PI * r;
                    return (
                      <div className="flex items-center justify-center my-3">
                        <svg width="156" height="156" viewBox="0 0 156 156">
                          {chartFrentes.map((f, idx) => {
                            const frac = f.Previsto / total;
                            const dash = `${frac * c} ${c}`;
                            const offset = -acc * c;
                            acc += frac;
                            return (
                              <circle
                                key={f.name}
                                cx="78"
                                cy="78"
                                r={r}
                                fill="transparent"
                                stroke={COLORS[idx % COLORS.length]}
                                strokeWidth="22"
                                strokeDasharray={dash}
                                strokeDashoffset={offset}
                                transform="rotate(-90 78 78)"
                              />
                            );
                          })}
                          <text x="78" y="74" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="bold">
                            {fmtNum(kpis.pctGeral, 1)}%
                          </text>
                          <text x="78" y="91" textAnchor="middle" fill="#94a3b8" fontSize="10">
                            Avanço Geral
                          </text>
                        </svg>
                      </div>
                    );
                  })()}
                </div>
                <div className="space-y-2.5 mt-2">
                  {chartFrentes.map((f, idx) => {
                    const pFrente = f.Previsto > 0 ? (f.Realizado / f.Previsto) * 100 : 0;
                    return (
                      <div key={f.name} className="bg-slate-800/60 px-3 py-2.5 rounded-xl space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[idx] }} />
                            <span className="text-slate-200 font-semibold">{f.name}</span>
                          </div>
                          <span className="font-bold text-emerald-400">{fmtNum(pFrente, 1)}%</span>
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                          <span>Real: {fmtNum(f.Realizado, 0)} m²</span>
                          <span>Prev: {fmtNum(f.Previsto, 0)} m²</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ===================================================================== */}
        {/* ABA 2: BASE UNIFICADA DE SPOOLS, ESTRUTURAS E EQUIPAMENTOS            */}
        {/* ===================================================================== */}
        {activeTab === 'base' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Base Unificada de Pintura (Tubulação + Estruturas + Equipamentos)</h2>
                <p className="text-xs text-slate-400">
                  Exibindo {filteredItems.length.toLocaleString('pt-BR')} itens • Soma Filtrada: <strong className="text-white">{fmtNum(filteredItems.reduce((a, b) => a + b.areaM2, 0))} m²</strong> | Realizado: <strong className="text-emerald-400">{fmtNum(filteredItems.reduce((a, b) => a + b.realizadoM2, 0))} m²</strong> | Saldo: <strong className="text-amber-400">{fmtNum(filteredItems.reduce((a, b) => a + b.saldoM2, 0))} m²</strong>
                </p>
              </div>
            </div>

            {/* FILTROS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Buscar TAG, Isométrico, Pasta..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <select
                value={frenteFiltro}
                onChange={(e) => { setFrenteFiltro(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="TODAS">Disciplina: Todas</option>
                <option value="Tubulação">Tubulação</option>
                <option value="Estrutura Metálica">Estrutura Metálica</option>
                <option value="Mecânica">Equipamentos / Mecânica</option>
              </select>

              <select
                value={areaFiltro}
                onChange={(e) => { setAreaFiltro(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              >
                {areasList.map((a) => (
                  <option key={a} value={a}>{a === 'TODAS' ? 'Área: Todas' : a}</option>
                ))}
              </select>

              <select
                value={marcoFiltro}
                onChange={(e) => { setMarcoFiltro(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              >
                {marcosList.map((m) => (
                  <option key={m} value={m}>{m === 'TODOS' ? 'Marco / ID P6: Todos' : m}</option>
                ))}
              </select>

              <select
                value={statusFiltro}
                onChange={(e) => { setStatusFiltro(e.target.value); setPage(1); }}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="TODOS">Status: Todos</option>
                <option value="CONCLUÍDO">Concluído</option>
                <option value="EM ANDAMENTO">Em Andamento</option>
                <option value="PENDENTE">Pendente</option>
              </select>
            </div>

            {/* TABELA */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Frente</th>
                    <th className="py-2.5 px-3">Área</th>
                    <th className="py-2.5 px-3">TAG / Spool</th>
                    <th className="py-2.5 px-3 text-center">Trat.</th>
                    <th className="py-2.5 px-3 text-center">Primer</th>
                    <th className="py-2.5 px-3 text-center">Interm.</th>
                    <th className="py-2.5 px-3 text-center">Acab.</th>
                    <th className="py-2.5 px-3 text-right">Previsto (m²)</th>
                    <th className="py-2.5 px-3 text-right">Realizado (m²)</th>
                    <th className="py-2.5 px-3 text-right">Saldo (m²)</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {paginatedItems.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          it.frente === 'Tubulação' ? 'bg-sky-500/15 text-sky-400' :
                          it.frente === 'Estrutura Metálica' ? 'bg-indigo-500/15 text-indigo-400' :
                          'bg-amber-500/15 text-amber-400'
                        }`}>
                          {it.frente}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-300 whitespace-nowrap">{it.area}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-white whitespace-nowrap" title={it.descricao}>{it.tag}</td>
                      <td className="py-2 px-3 text-center font-mono text-[11px] text-amber-300">{fmtNum(it.pctTrat, 0)}%</td>
                      <td className="py-2 px-3 text-center font-mono text-[11px] text-sky-300">{fmtNum(it.pctFundo, 0)}%</td>
                      <td className="py-2 px-3 text-center font-mono text-[11px] text-indigo-300">{fmtNum(it.pctInterm, 0)}%</td>
                      <td className="py-2 px-3 text-center font-mono text-[11px] text-emerald-300">{fmtNum(it.pctAcab, 0)}%</td>
                      <td className="py-2 px-3 text-right font-medium text-slate-200">{fmtNum(it.areaM2)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-400">{fmtNum(it.realizadoM2)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-amber-400">{fmtNum(it.saldoM2)}</td>
                      <td className="py-2 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          it.status.includes('CONCLUÍDO') ? 'bg-emerald-500/20 text-emerald-300' :
                          it.status === 'EM ANDAMENTO' ? 'bg-sky-500/20 text-sky-300' :
                          'bg-slate-800 text-slate-400'
                        }`}>
                          {it.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* PAGINAÇÃO */}
            <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
              <span>Página {page} de {totalPages}</span>
              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded bg-slate-800 disabled:opacity-40 hover:bg-slate-700 text-white"
                >
                  Anterior
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded bg-slate-800 disabled:opacity-40 hover:bg-slate-700 text-white"
                >
                  Próxima
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ABA 3: COLAR EXCEL & GERAR PROGRAMAÇÃO SEMANAL                        */}
        {/* ===================================================================== */}
        {activeTab === 'programacao' && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <ClipboardPaste className="w-5 h-5 text-sky-400" />
                    Importador Rápido de Programação Excel → Programação Semanal
                  </h2>
                  <p className="text-xs text-slate-400">
                    Copie células/linhas direto do seu Excel (TAG do Spool, Pasta STH ou Equipamento + Metragem opcional) e cole abaixo. O sistema cruza automaticamente com a base de Tubulação e Estruturas!
                  </p>
                </div>
                <button
                  onClick={handleExportarProgExcel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow"
                >
                  <Download className="w-4 h-4" />
                  Exportar Programação (.xlsx)
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Semana de Programação</label>
                  <input
                    type="text"
                    value={semanaAlvo}
                    onChange={(e) => setSemanaAlvo(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Equipe Padrão Atribuída</label>
                  <select
                    value={equipeProgDefault}
                    onChange={(e) => setEquipeProgDefault(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {equipes.map((eq) => (
                      <option key={eq.id} value={eq.nome}>{eq.nome} ({eq.encarregado})</option>
                    ))}
                  </select>
                </div>
              </div>

              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Cole aqui as linhas copiadas do Excel (Ctrl+V)...\nExemplo:\n00GMA10BR005-001\t0,858\tAcabamento\nUTE-CM-ED-CI-15011\t19,25\tTratamento + Primer + Acab."}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              />

              <div className="flex items-center justify-between">
                <button
                  onClick={handleProcessarColagemExcel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
                >
                  <Sparkles className="w-4 h-4" />
                  Gerar Programação Semanal
                </button>
                {progSemana.length > 0 && (
                  <button
                    onClick={() => setProgSemana([])}
                    className="text-xs text-rose-400 hover:text-rose-300"
                  >
                    Limpar Lista Programada
                  </button>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">
                Programação Semanal Consolidada ({progSemana.length} itens • Total: {fmtNum(progSemana.reduce((a, b) => a + Number(b.m2Prog || 0), 0))} m²)
              </h3>
              {progSemana.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  Nenhum item programado ainda. Cole linhas do Excel acima para gerar a programação da semana.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                        <th className="py-2 px-3">Semana</th>
                        <th className="py-2 px-3">Frente</th>
                        <th className="py-2 px-3">Área</th>
                        <th className="py-2 px-3">TAG / Spool</th>
                        <th className="py-2 px-3">Descrição</th>
                        <th className="py-2 px-3">Etapa</th>
                        <th className="py-2 px-3 text-right">Meta (m²)</th>
                        <th className="py-2 px-3">Equipe</th>
                        <th className="py-2 px-3 text-center">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {progSemana.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-semibold text-sky-400 whitespace-nowrap">{p.semana}</td>
                          <td className="py-2 px-3 text-slate-300">{p.frente}</td>
                          <td className="py-2 px-3 text-slate-300">{p.area}</td>
                          <td className="py-2 px-3 font-mono font-bold text-white">{p.tag}</td>
                          <td className="py-2 px-3 text-slate-400 max-w-xs truncate">{p.descricao}</td>
                          <td className="py-2 px-3 text-emerald-300">{p.etapaProg}</td>
                          <td className="py-2 px-3 text-right font-bold text-white">{fmtNum(p.m2Prog)}</td>
                          <td className="py-2 px-3 text-slate-300">{p.equipe}</td>
                          <td className="py-2 px-3 text-center">
                            <button
                              onClick={() => setProgSemana((prev) => prev.filter((x) => x.id !== p.id))}
                              className="text-rose-400 hover:text-rose-300 p-1"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ABA 4: EXTRAÇÃO DO AVANÇO DIÁRIO E SEMANAL                            */}
        {/* ===================================================================== */}
        {activeTab === 'avanco' && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white">Extração Consolidada do Avanço Diário & Semanal por Etapa</h2>
                  <p className="text-xs text-slate-400">
                    Todos os lançamentos feitos na aba <strong>"Lançamento de Campo"</strong> aparecem aqui automaticamente separados por Semana e por Etapa (Tratamento, Primer, Intermediária e Acabamento).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportarAvancoExcel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  <Download className="w-4 h-4" />
                  Exportar Relatório Diário + Semanal (.xlsx)
                </button>
              </div>

              {/* CARDS SEMANAIS DETALHADOS POR ETAPA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {resumoSemanalApont.map((s) => (
                  <div key={s.semana} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-sky-400">{s.semana}</span>
                      <span className="text-xs text-slate-400">{s.registros} lançamentos</span>
                    </div>
                    <div className="text-2xl font-bold text-white">{fmtNum(s.totalM2)} m² <span className="text-xs font-normal text-slate-400">brutos</span></div>
                    <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-800/80 text-xs">
                      <div className="text-amber-300">Tratamento: <strong>{fmtNum(s.tratM2)} m²</strong></div>
                      <div className="text-sky-300">Primer: <strong>{fmtNum(s.fundoM2)} m²</strong></div>
                      <div className="text-indigo-300">Interm.: <strong>{fmtNum(s.intermM2)} m²</strong></div>
                      <div className="text-emerald-300">Acabam.: <strong>{fmtNum(s.acabM2)} m²</strong></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* HISTÓRICO DIÁRIO COMPLETO */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white mb-3">Histórico de Apontamentos Diários de Campo</h3>
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Semana</th>
                      <th className="py-2 px-3">Frente</th>
                      <th className="py-2 px-3">Área</th>
                      <th className="py-2 px-3">TAG / Spool</th>
                      <th className="py-2 px-3">Etapa Executada</th>
                      <th className="py-2 px-3 text-right">Avanço (m²)</th>
                      <th className="py-2 px-3">Equipe</th>
                      <th className="py-2 px-3 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {apontamentos.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-slate-300 whitespace-nowrap">{fmtDateBR(a.data)}</td>
                        <td className="py-2 px-3 font-semibold text-sky-400">{a.semana}</td>
                        <td className="py-2 px-3 text-slate-300">{a.frente}</td>
                        <td className="py-2 px-3 text-slate-300">{a.area}</td>
                        <td className="py-2 px-3 font-mono font-bold text-white">{a.tag}</td>
                        <td className="py-2 px-3 font-semibold text-emerald-400">{a.etapa}</td>
                        <td className="py-2 px-3 text-right font-bold text-white">{fmtNum(a.m2)}</td>
                        <td className="py-2 px-3 text-slate-300">{a.equipe}</td>
                        <td className="py-2 px-3 text-center">
                          <button
                            onClick={() => setApontamentos((prev) => prev.filter((x) => x.id !== a.id))}
                            className="text-rose-400 hover:text-rose-300 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ABA 5: RETRABALHO & RNC                                               */}
        {/* ===================================================================== */}
        {activeTab === 'retrabalho' && (
          <div className="space-y-6">
            <form onSubmit={handleAddRetrabalho} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white">Controle de Retrabalho & Não Conformidades (RNC Pintura)</h2>
                <p className="text-xs text-slate-400">Rastreamento de danos mecânicos pós-montagem, falhas de aderência/EPS, contaminação ou refazimento após teste hidrostático.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Data Ocorrência</label>
                  <input
                    type="date"
                    value={novoRetrab.data}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, data: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Frente</label>
                  <select
                    value={novoRetrab.frente}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, frente: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="Tubulação">Tubulação</option>
                    <option value="Estrutura Metálica">Estrutura Metálica</option>
                    <option value="Mecânica">Equipamentos / Mecânica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Área</label>
                  <select
                    value={novoRetrab.area}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, area: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {areasList.filter((a) => a !== 'TODAS').map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">TAG / Spool Afetado</label>
                  <input
                    type="text"
                    placeholder="Ex: 20LBA10BR004-002"
                    value={novoRetrab.tag}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, tag: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Motivo / Causa Raiz</label>
                  <input
                    type="text"
                    value={novoRetrab.motivo}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, motivo: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Escopo a Refazer</label>
                  <input
                    type="text"
                    value={novoRetrab.etapaRefazer}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, etapaRefazer: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Área Retrabalho (m²)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={novoRetrab.m2}
                    onChange={(e) => setNovoRetrab({ ...novoRetrab, m2: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
                  >
                    <Plus className="w-4 h-4" />
                    Registrar Retrabalho
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                      <th className="py-2 px-3">ID</th>
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Frente</th>
                      <th className="py-2 px-3">Área</th>
                      <th className="py-2 px-3">TAG / Spool</th>
                      <th className="py-2 px-3">Motivo</th>
                      <th className="py-2 px-3">Escopo Refazer</th>
                      <th className="py-2 px-3 text-right">Área (m²)</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {retrabalhos.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono font-bold text-rose-400">{r.id}</td>
                        <td className="py-2 px-3 text-slate-300">{fmtDateBR(r.data)}</td>
                        <td className="py-2 px-3 text-slate-300">{r.frente}</td>
                        <td className="py-2 px-3 text-slate-300">{r.area}</td>
                        <td className="py-2 px-3 font-mono font-bold text-white">{r.tag}</td>
                        <td className="py-2 px-3 text-slate-300">{r.motivo}</td>
                        <td className="py-2 px-3 text-slate-400">{r.etapaRefazer}</td>
                        <td className="py-2 px-3 text-right font-bold text-rose-300">{fmtNum(r.m2)}</td>
                        <td className="py-2 px-3 text-center">
                          <select
                            value={r.status}
                            onChange={(e) =>
                              setRetrabalhos((prev) =>
                                prev.map((x) => (x.id === r.id ? { ...x, status: e.target.value } : x))
                              )
                            }
                            className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                          >
                            <option value="Pendente">Pendente</option>
                            <option value="Em Execução">Em Execução</option>
                            <option value="Concluído">Concluído</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ABA 6: EQUIPES & EFETIVO                                              */}
        {/* ===================================================================== */}
        {activeTab === 'equipes' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Gestão de Equipes, Encarregados e Capacidade Diária (m²/dia)</h2>
                <p className="text-xs text-slate-400">
                  Capacidade instalada total: <strong className="text-emerald-400">{fmtNum(equipes.reduce((a, b) => a + Number(b.metaDiariaM2 || 0), 0), 0)} m²/dia</strong> • Efetivo total: <strong className="text-sky-400">{equipes.reduce((a, b) => a + Number(b.pintores || 0) + Number(b.ajudantes || 0), 0)} profissionais</strong>
                </p>
              </div>
              <button
                onClick={() =>
                  setEquipes((prev) => [
                    ...prev,
                    {
                      id: `EQ-0${prev.length + 1}`,
                      nome: `Equipe 0${prev.length + 1} — Nova Frente`,
                      encarregado: 'A Definir',
                      frente: 'Tubulação',
                      pintores: 3,
                      ajudantes: 2,
                      metaDiariaM2: 40,
                      status: 'Ativa',
                    },
                  ])
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
              >
                <Plus className="w-4 h-4" />
                Nova Equipe
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {equipes.map((eq) => (
                <div key={eq.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono text-sky-400">{eq.id} • {eq.frente}</span>
                      <input
                        type="text"
                        value={eq.nome}
                        onChange={(e) =>
                          setEquipes((prev) => prev.map((x) => (x.id === eq.id ? { ...x, nome: e.target.value } : x)))
                        }
                        className="w-full bg-transparent font-bold text-sm text-white border-b border-transparent focus:border-sky-500 focus:outline-none mt-0.5"
                      />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                      {eq.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-slate-900 p-2 rounded-lg">
                      <span className="text-[10px] text-slate-400 block">Encarregado</span>
                      <input
                        type="text"
                        value={eq.encarregado}
                        onChange={(e) =>
                          setEquipes((prev) => prev.map((x) => (x.id === eq.id ? { ...x, encarregado: e.target.value } : x)))
                        }
                        className="w-full bg-transparent font-semibold text-white focus:outline-none"
                      />
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg">
                      <span className="text-[10px] text-slate-400 block">Pintores / Ajud.</span>
                      <div className="font-bold text-sky-300">{eq.pintores}P + {eq.ajudantes}A</div>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg">
                      <span className="text-[10px] text-slate-400 block">Meta m²/dia</span>
                      <input
                        type="number"
                        value={eq.metaDiariaM2}
                        onChange={(e) =>
                          setEquipes((prev) => prev.map((x) => (x.id === eq.id ? { ...x, metaDiariaM2: Number(e.target.value) } : x)))
                        }
                        className="w-full bg-transparent font-bold text-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
