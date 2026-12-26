import API_URL from '../services/api';
// ...restante do código permanece igual...
import React, { useState, useEffect } from 'react';

const campos = [
  { name: 'CNPJ', label: 'CNPJ' },
  { name: 'DADO_INFORMADO', label: 'Dado Informado' },
  { name: 'SERVICO', label: 'Serviço' },
  { name: 'UNIDADE_DA_FEDERACAO_UF', label: 'UF' },
  { name: 'VALORES', label: 'Valores' },
  { name: 'DATA', label: 'DADOS' },
  { name: 'JUSTIFICATIVA', label: 'Justificativa' },
];

const opcoesDadoInformado = [
  'Receita_Operacional_Líquida_ROL',
  'Capital_Expenditure_CAPEX',
  'Tráfego_Dados_Total_MB',
];

const opcoesServico = ['SCM', 'SVA', 'OUTROS'];
const opcoesUF = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO','BR'
];

const indicadoresRelatorio = {
  receita: 'Receita_Operacional_Líquida_ROL',
  capex: 'Capital_Expenditure_CAPEX',
  trafego: 'Tráfego_Dados_Total_MB',
};

const camposCSV = [
  'CNPJ',
  'DADO_INFORMADO',
  'SERVICO',
  'UNIDADE_DA_FEDERACAO_UF',
  'VALORES',
  'DATA',
  'JUSTIFICATIVA',
];

function analisarCSV(conteudo) {
  const linhas = [];
  let linha = [];
  let valor = '';
  let entreAspas = false;

  for (let i = 0; i < conteudo.length; i += 1) {
    const caractere = conteudo[i];

    if (entreAspas) {
      if (caractere === '"' && conteudo[i + 1] === '"') {
        valor += '"';
        i += 1;
      } else if (caractere === '"') {
        entreAspas = false;
      } else {
        valor += caractere;
      }
    } else if (caractere === '"' && valor === '') {
      entreAspas = true;
    } else if (caractere === ';') {
      linha.push(valor);
      valor = '';
    } else if (caractere === '\r' || caractere === '\n') {
      linha.push(valor);
      linhas.push(linha);
      linha = [];
      valor = '';
      if (caractere === '\r' && conteudo[i + 1] === '\n') i += 1;
    } else {
      valor += caractere;
    }
  }

  if (entreAspas) {
    throw new Error('O arquivo contém um campo entre aspas que não foi fechado.');
  }
  if (valor !== '' || linha.length > 0) {
    linha.push(valor);
    linhas.push(linha);
  }

  return linhas;
}

function converterValorParaCentavos(valor) {
  const texto = String(valor || '').trim();
  if (!texto) return 0;

  const normalizado = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : texto;
  if (!/^-?\d+(?:\.\d+)?$/.test(normalizado)) {
    throw new Error(`Valor de CAPEX inválido: "${texto}".`);
  }

  return Math.round(Number(normalizado) * 100);
}

export function completarDadosRelatorio(linhas, datas) {
  const ufsEstados = opcoesUF.filter(uf => uf !== 'BR');
  const { receita, capex, trafego } = indicadoresRelatorio;
  let capexCorrigido = 0;
  let capexConsolidados = 0;
  let linhasAdicionadas = 0;
  let valoresCompletados = 0;

  if (linhas.some(linha => linha.SERVICO === 'OUTROS' && linha.DADO_INFORMADO === trafego)) {
    throw new Error('O serviço OUTROS não permite o indicador Tráfego_Dados_Total_MB.');
  }

  const linhasSemCapex = [];
  const gruposCapex = new Map();
  linhas.forEach(linha => {
    if (linha.DADO_INFORMADO !== capex || !['SCM', 'SVA', 'OUTROS'].includes(linha.SERVICO)) {
      linhasSemCapex.push({ ...linha });
      return;
    }

    const chave = JSON.stringify([linha.CNPJ, linha.SERVICO, linha.DATA]);
    const grupo = gruposCapex.get(chave) || [];
    grupo.push(linha);
    gruposCapex.set(chave, grupo);
  });

  gruposCapex.forEach(grupo => {
    const valorEmCentavos = grupo.reduce(
      (total, linha) => total + converterValorParaCentavos(linha.VALORES),
      0
    );
    const justificativas = [...new Set(grupo.map(linha => String(linha.JUSTIFICATIVA || '').trim()).filter(Boolean))];
    capexCorrigido += grupo.filter(linha => linha.UNIDADE_DA_FEDERACAO_UF !== 'BR').length;
    capexConsolidados += Math.max(0, grupo.length - 1);
    linhasSemCapex.push({
      ...grupo[0],
      UNIDADE_DA_FEDERACAO_UF: 'BR',
      VALORES: (valorEmCentavos / 100).toFixed(2).replace('.', ','),
      JUSTIFICATIVA: justificativas.join(' | '),
    });
  });

  const linhasCompletas = linhasSemCapex;
  linhasCompletas.forEach(linha => {
    if (
      ['SCM', 'SVA', 'OUTROS'].includes(linha.SERVICO) &&
      [receita, capex, trafego].includes(linha.DADO_INFORMADO) &&
      datas.includes(linha.DATA) &&
      !String(linha.VALORES || '').trim()
    ) {
      linha.VALORES = '0,00';
      valoresCompletados += 1;
    }
  });

  const temLinha = (servico, dado, data, uf) => linhasCompletas.some(linha =>
    linha.SERVICO === servico &&
    linha.DADO_INFORMADO === dado &&
    linha.DATA === data &&
    (uf === undefined || linha.UNIDADE_DA_FEDERACAO_UF === uf)
  );

  const adicionarLinha = (servico, dado, uf, data) => {
    const linhaServico = linhasCompletas.find(linha => linha.SERVICO === servico);
    linhasCompletas.push({
      CNPJ: linhaServico?.CNPJ || linhasCompletas[0]?.CNPJ || '',
      DADO_INFORMADO: dado,
      SERVICO: servico,
      UNIDADE_DA_FEDERACAO_UF: uf,
      VALORES: '0,00',
      DATA: data,
      JUSTIFICATIVA: '',
    });
    linhasAdicionadas += 1;
  };

  datas.forEach(data => {
    [
      { servico: 'SCM', dados: [receita, trafego] },
      { servico: 'SVA', dados: [receita, trafego] },
      { servico: 'OUTROS', dados: [receita] },
    ].forEach(({ servico, dados }) => {
      dados.forEach(dado => {
        ufsEstados.forEach(uf => {
          if (!temLinha(servico, dado, data, uf)) {
            adicionarLinha(servico, dado, uf, data);
          }
        });
      });
    });

    ['SCM', 'SVA', 'OUTROS'].forEach(servico => {
      if (!temLinha(servico, capex, data, 'BR')) {
        adicionarLinha(servico, capex, 'BR', data);
      }
    });
  });

  return { linhas: linhasCompletas, capexCorrigido, capexConsolidados, linhasAdicionadas, valoresCompletados };
}

function criarLinha(cnpj, dadoInformado = '', data = '') {
  return {
    CNPJ: cnpj || '',
    DADO_INFORMADO: dadoInformado,
    SERVICO: 'SCM',
    UNIDADE_DA_FEDERACAO_UF: '',
    VALORES: '',
    DATA: data,
    JUSTIFICATIVA: '',
  };
}

function normalizarConteudoCSV(conteudo = '') {
  let texto = String(conteudo).replace(/^\s+/, '');
  texto = texto.replace(/([^\r])\n/g, '$1\r\n');
  texto = texto.replace(/(\r\n)+$/g, '');
  return texto + '\r\n';
}

function criarBlobCSV(conteudo = '') {
  const BOM = '\uFEFF';
  return new Blob([BOM + normalizarConteudoCSV(conteudo)], { type: 'text/csv;charset=utf-8;' });
}

function limparCnpj(valor = '') {
  return String(valor || '').replace(/\D/g, '');
}

export default function TabelaRelatorioEconomico({ cnpjPadrao, dataPadrao, datasPadrao, razaoSocial = '', semestre = 'SEM1', ano = '' }) {
  // Busca o CNPJ do cliente do card (localStorage)
  let cnpjCliente = cnpjPadrao;
  try {
    const salvo = localStorage.getItem('clienteSelecionado');
    if (salvo) {
      const obj = JSON.parse(salvo);
      if (obj.cnpj) cnpjCliente = obj.cnpj;
    }
  } catch {}
  // Histórico de exportações CSV
  const historicoKey = `historicoCSVRelatorioEconomico_${limparCnpj(cnpjCliente) || 'semcnpj'}`;
  const [historicoCSV, setHistoricoCSV] = useState(() => {
    const salvo = localStorage.getItem(historicoKey);
    if (!salvo) return [];
    // Garante que cada item tenha uma URL de download válida
    return JSON.parse(salvo).map(item => {
      const blob = criarBlobCSV(item.conteudo);
      return { ...item, url: URL.createObjectURL(blob) };
    });
  });

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(historicoKey);
      if (!salvo) {
        setHistoricoCSV([]);
        return;
      }

      const lista = JSON.parse(salvo).map(item => {
        const blob = criarBlobCSV(item.conteudo);
        return { ...item, url: URL.createObjectURL(blob) };
      });
      setHistoricoCSV(lista);
    } catch {
      setHistoricoCSV([]);
    }
  }, [historicoKey]);

  const [linhas, setLinhas] = useState([
    criarLinha(cnpjCliente, 'Receita_Operacional_Líquida_ROL', datasPadrao ? datasPadrao[0] : (dataPadrao || '')),
    criarLinha(cnpjCliente, 'Capital_Expenditure_CAPEX', datasPadrao ? datasPadrao[1] : (dataPadrao || '')),
    criarLinha(cnpjCliente, 'Tráfego_Dados_Total_MB', datasPadrao ? datasPadrao[2] : (dataPadrao || '')),
    criarLinha(cnpjCliente, 'Receita_Operacional_Líquida_ROL', datasPadrao ? datasPadrao[3] : (dataPadrao || '')),
    criarLinha(cnpjCliente, 'Capital_Expenditure_CAPEX', datasPadrao ? datasPadrao[4] : (dataPadrao || '')),
    criarLinha(cnpjCliente, 'Tráfego_Dados_Total_MB', datasPadrao ? datasPadrao[5] : (dataPadrao || '')),
  ]);

  const [linhasSalvas, setLinhasSalvas] = useState([]);
  const handleSalvarLinhas = () => {
    setLinhasSalvas([...linhasSalvas, ...linhas]);
    setLinhas([
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[0] : (dataPadrao || '')),
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[1] : (dataPadrao || '')),
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[2] : (dataPadrao || '')),
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[3] : (dataPadrao || '')),
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[4] : (dataPadrao || '')),
      criarLinha(cnpjCliente, '', datasPadrao ? datasPadrao[5] : (dataPadrao || '')),
    ]);
  };

  // Limpa linhas salvas somente após gerar CSV
  // (Função duplicada removida. A versão correta de handleCSV permanece no arquivo.)

  // Função correta para excluir do histórico (agora no escopo do componente)
  const handleExcluirHistorico = (idx) => {
    setHistoricoCSV(prev => {
      const novoHistorico = prev.filter((item, i) => {
        if (i === idx && item.url) {
          // Libera o blob da memória
          URL.revokeObjectURL(item.url);
        }
        return i !== idx;
      });
      localStorage.setItem(historicoKey, JSON.stringify(novoHistorico.map(({url, ...rest}) => rest)));
      return novoHistorico;
    });
  };

  const handleChange = (idx, campo, valor) => {
    setLinhas(linhas => linhas.map((linha, i) => i === idx ? { ...linha, [campo]: valor } : linha));
  };

  const handleCSV = () => {
    const header = camposCSV.join(';');
    const rows = linhasSalvas.map(linha => camposCSV
      .map(campo => {
        const valor = String(linha[campo] || '');
        return /[;"\r\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
      })
      .join(';'));
    // Usa CRLF como quebra de linha e garante CRLF ao final
    const csv = normalizarConteudoCSV([header, ...rows].join('\r\n'));
    // Monta nome do arquivo conforme padrão solicitado
    let nomeRazao = razaoSocial
      ? razaoSocial.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').toUpperCase()
      : 'RAZAOSOCIAL';
    let nomeAno = ano || (datasPadrao && datasPadrao[0] ? (datasPadrao[0].split('/')[2] || '') : 'ANO');
    let sem = (semestre || '').toString().replace(/[^12]/g, '').replace(/^$/, '1');
    let nomeArquivo = `REL_ECON_${nomeRazao}_${nomeAno}_SEM${sem}.csv`;
    // Salvar histórico (download só pelo histórico)
    const blob = criarBlobCSV(csv);
    const url = URL.createObjectURL(blob);
    const novoHistorico = [
      { data: new Date().toLocaleString(), conteudo: csv, nome: nomeArquivo, url },
      ...historicoCSV
    ].slice(0, 10); // Limita a 10 últimos
    setHistoricoCSV(novoHistorico);
    localStorage.setItem(historicoKey, JSON.stringify(novoHistorico));
    // Log da ação no backend
      fetch(`${API_URL}/api/acao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'GERAR_CSV_RELATORIO_ECONOMICO',
        usuario: cnpjCliente || 'desconhecido',
        detalhes: { nomeArquivo, semestre, ano: nomeAno, razaoSocial }
      })
    });
    // Não limpa linhasSalvas após gerar CSV
  };

  const handleImportarArquivo = (e) => {
    const input = e.target;
    const arquivo = input.files && input.files[0];
    input.value = '';
    if (!arquivo) return;

    const reader = new FileReader();
    reader.onerror = () => {
      window.alert('Não foi possível ler o arquivo selecionado.');
    };
    reader.onload = (evento) => {
      try {
        const conteudo = String(evento.target.result || '').replace(/^\uFEFF/, '');
        const registros = analisarCSV(conteudo);
        if (registros.length < 2) {
          window.alert('O arquivo não contém linhas para importar.');
          return;
        }

        const cabecalho = registros[0].map(campo => campo.trim().toUpperCase());
        const indices = camposCSV.map(campo => cabecalho.indexOf(campo));
        const camposAusentes = camposCSV.filter((_, idx) => indices[idx] === -1);
        if (camposAusentes.length > 0) {
          window.alert(`Cabeçalho inválido. Campos ausentes: ${camposAusentes.join(', ')}`);
          return;
        }

        const linhasImportadas = registros.slice(1)
          .map(valores => camposCSV.reduce((linha, campo, idx) => {
            linha[campo] = String(valores[indices[idx]] || '').trim();
            return linha;
          }, {}))
          .filter(linha => camposCSV.some(campo => linha[campo] !== ''))
          .map(linha => ({
            ...linha,
            CNPJ: linha.CNPJ || cnpjCliente || '',
          }));

        if (linhasImportadas.length === 0) {
          window.alert('O arquivo não contém linhas preenchidas para importar.');
          return;
        }

        const datasDoRelatorio = [...new Set(
          (datasPadrao || []).filter(Boolean).length > 0
            ? datasPadrao.filter(Boolean)
            : linhasImportadas.map(linha => linha.DATA).filter(Boolean)
        )];
        if (datasDoRelatorio.length !== 2) {
          window.alert('Não foi possível identificar as duas datas trimestrais do relatório.');
          return;
        }

        const resultado = completarDadosRelatorio(linhasImportadas, datasDoRelatorio);
        const precisaConfirmar = resultado.capexCorrigido > 0 ||
          resultado.linhasAdicionadas > 0 ||
          resultado.valoresCompletados > 0;
        if (precisaConfirmar) {
          const confirmou = window.confirm(
            `Foram encontrados ${resultado.capexCorrigido} registro(s) CAPEX com UF diferente de BR, ${resultado.capexConsolidados} registro(s) CAPEX a consolidar e ${resultado.linhasAdicionadas} combinação(ões) faltante(s). ` +
            `${resultado.valoresCompletados} linha(s) sem valor. Se confirmar, CAPEX será somado por serviço e data em uma linha nacional (BR), as linhas ausentes serão criadas e valores em branco serão preenchidos com 0,00. ` +
            'Confirme somente se essas ausências significam que não houve operação.'
          );
          if (!confirmou) {
            window.alert('Arquivo não importado. Nenhuma correção foi aplicada.');
            return;
          }
        }

        setLinhasSalvas(resultado.linhas);
        window.alert(
          `Arquivo carregado com ${resultado.linhas.length} linha(s). ` +
          `CAPEX ajustados: ${resultado.capexCorrigido}; CAPEX consolidados: ${resultado.capexConsolidados}; linhas adicionadas: ${resultado.linhasAdicionadas}; valores preenchidos: ${resultado.valoresCompletados}. ` +
          'Clique em "Gerar CSV" para criar o arquivo.'
        );
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : 'Formato CSV inválido.';
        window.alert(`Não foi possível importar o arquivo: ${mensagem}`);
      }
    };
    reader.readAsText(arquivo, 'UTF-8');
  };

  const handleAdicionarLinha = () => {
    setLinhas(linhas => ([
      ...linhas,
      criarLinha(cnpjCliente)
    ]));
  };

  return (
    <div style={{background:'#fff',padding:24,borderRadius:12,boxShadow:'0 2px 8px #0001',maxWidth:1200,margin:'2rem auto'}}>
      <h2>Formulário</h2>
      <div style={{marginBottom:16}}>
        <label style={{fontWeight:600,marginRight:8}} htmlFor="arquivo-relatorio-economico">
          Carregar arquivo CSV pronto:
        </label>
        <input
          id="arquivo-relatorio-economico"
          type="file"
          accept=".csv,text/csv"
          onChange={handleImportarArquivo}
        />
      </div>
      <table style={{width:'100%',marginBottom:16,tableLayout:'fixed'}}>
        <thead>
          <tr>
            <th style={{textAlign:'center',fontWeight:600}}>CNPJ</th>
            <th style={{textAlign:'center',fontWeight:600}}>Dado Informado</th>
            <th style={{textAlign:'center',fontWeight:600}}>Serviço</th>
            <th style={{textAlign:'center',fontWeight:600}}>UF</th>
            <th style={{textAlign:'center',fontWeight:600}}>Valores</th>
            <th style={{textAlign:'center',fontWeight:600}}>DADOS</th>
            <th style={{textAlign:'center',fontWeight:600}}>Justificativa</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, idx) => (
            <tr key={idx}>
              <td style={{textAlign:'center'}}><input value={linha.CNPJ} onChange={e => handleChange(idx, 'CNPJ', e.target.value)} placeholder={cnpjCliente || ''} style={{width:'100%',textAlign:'center'}} /></td>
              <td>
                <select value={linha.DADO_INFORMADO} onChange={e => handleChange(idx, 'DADO_INFORMADO', e.target.value)} style={{width:'100%'}}>
                  <option value="">Selecione</option>
                  {opcoesDadoInformado.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </td>
              <td>
                <select value={linha.SERVICO} onChange={e => handleChange(idx, 'SERVICO', e.target.value)} style={{width:'100%'}}>
                  {opcoesServico.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </td>
              <td style={{textAlign:'center'}}>
                <select value={linha.UNIDADE_DA_FEDERACAO_UF} onChange={e => handleChange(idx, 'UNIDADE_DA_FEDERACAO_UF', e.target.value)} style={{width:'100%',textAlign:'center'}}>
                  <option value="">Selecione</option>
                  {opcoesUF.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </td>
              <td style={{textAlign:'center'}}>
                <input
                  value={linha.VALORES}
                  onChange={e => {
                    let valor = e.target.value.replace(/[^0-9]/g, '');
                    if (!valor) valor = '0';
                    valor = (parseInt(valor, 10) / 100).toFixed(2).replace('.', ',');
                    handleChange(idx, 'VALORES', valor);
                  }}
                  placeholder="0,00"
                  style={{background: linha.VALORES ? undefined : '#f5f5f5', width:'100%',textAlign:'center'}}
                  inputMode="numeric"
                />
              </td>
              <td style={{textAlign:'center'}}>
                <input value={linha.DATA} onChange={e => handleChange(idx, 'DATA', e.target.value)} style={{width:'100%',textAlign:'center'}} />
              </td>
              <td style={{textAlign:'center'}}>
                <input value={linha.JUSTIFICATIVA} onChange={e => handleChange(idx, 'JUSTIFICATIVA', e.target.value)} style={{width:'100%',textAlign:'center'}} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        onClick={handleAdicionarLinha}
        style={{
          background: 'linear-gradient(90deg, #1976d2 0%, #42a5f5 100%)',
          color: '#fff',
          border: 'none',
          borderRadius: 6,
          padding: '0.45rem 1.2rem',
          fontWeight: 600,
          fontSize: 15,
          cursor: 'pointer',
          marginRight: 10,
          boxShadow: '0 1px 4px #1976d233',
          transition: 'transform 0.15s, box-shadow 0.15s',
        }}
        onMouseOver={e => {
          e.currentTarget.style.transform = 'scale(1.05)';
          e.currentTarget.style.boxShadow = '0 4px 16px #1976d244';
        }}
        onMouseOut={e => {
          e.currentTarget.style.transform = 'scale(1)';
          e.currentTarget.style.boxShadow = '0 2px 8px #1976d233';
        }}
      >
        Adicionar Linha
      </button>
      <button
        onClick={handleSalvarLinhas}
        style={{
          background: 'linear-gradient(90deg, #388e3c 0%, #66bb6a 100%)',
          color: '#fff',
          border: 'none',
          borderRadius: 6,
          padding: '0.45rem 1.2rem',
          fontWeight: 600,
          fontSize: 15,
          cursor: 'pointer',
          marginRight: 10,
          boxShadow: '0 1px 4px #388e3c33',
          transition: 'transform 0.15s, box-shadow 0.15s',
        }}
        onMouseOver={e => {
          e.currentTarget.style.transform = 'scale(1.05)';
          e.currentTarget.style.boxShadow = '0 4px 16px #388e3c44';
        }}
        onMouseOut={e => {
          e.currentTarget.style.transform = 'scale(1)';
          e.currentTarget.style.boxShadow = '0 2px 8px #388e3c33';
        }}
      >
        Salvar Linhas
      </button>
      {linhasSalvas.length > 0 && (
        <div style={{marginTop:32}}>
          <h3>Linhas Salvas</h3>
          <table style={{width:'100%',background:'#f4f4f4',borderRadius:6,padding:8}}>
            <thead>
              <tr>
                {campos.map(c => <th key={c.name}>{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {linhasSalvas.map((linha, idx) => (
                <tr key={idx}>
                  {campos.map(c => <td key={c.name}>{linha[c.name]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}

        <button
          onClick={handleCSV}
          disabled={linhasSalvas.length === 0}
          style={{
            background: 'linear-gradient(90deg, #d32f2f 0%, #ff5252 100%)',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            padding: '0.45rem 1.2rem',
            fontWeight: 600,
            fontSize: 15,
            cursor: linhasSalvas.length === 0 ? 'not-allowed' : 'pointer',
            opacity: linhasSalvas.length === 0 ? 0.6 : 1,
            marginTop: 16,
            boxShadow: '0 1px 4px #d32f2f33',
          }}
        >
          Gerar CSV
        </button>

        {/* Histórico de exportações CSV */}
        <div style={{marginTop:32}}>
          <h3>Histórico de Arquivos Gerados</h3>
          <ul style={{listStyle:'none',padding:0}}>
            {historicoCSV.length === 0 ? (
              <li style={{color:'#888',textAlign:'center',padding:'16px 0'}}>Nenhum arquivo gerado ainda.</li>
            ) : (
              historicoCSV.map((item, idx) => (
                <li key={idx} style={{display:'flex',alignItems:'center',gap:12,marginBottom:8}}>
                  <span style={{fontSize:14,color:'#555',fontFamily:'monospace'}}>{item.nome || 'relatorio_economico.csv'}</span>
                  <span style={{fontSize:14,color:'#333'}}>{item.data}</span>
                  <a href={item.url} download={item.nome || 'relatorio_economico.csv'} target="_blank" rel="noopener noreferrer">
                    <button style={{background:'#1976d2',color:'#fff',border:'none',borderRadius:4,padding:'0.3rem 1.2rem',fontWeight:'bold',cursor:'pointer'}}>Download</button>
                  </a>
                  <button onClick={() => {
                    if (window.confirm('Tem certeza que deseja excluir este arquivo do histórico?')) {
                      handleExcluirHistorico(idx);
                    }
                  }} style={{background:'#d32f2f',color:'#fff',border:'none',borderRadius:4,padding:'0.3rem 1.2rem',fontWeight:'bold',cursor:'pointer'}}>Excluir</button>
                </li>
              ))
            )}
          </ul>
        </div>
    </div>
  );
}
