import { completarDadosRelatorio } from './TabelaRelatorioEconomico';

const data = '31/03/2026';
const capex = 'Capital_Expenditure_CAPEX';
const receita = 'Receita_Operacional_Líquida_ROL';
const trafego = 'Tráfego_Dados_Total_MB';
const ufs = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
];

function criarLinha(dado, servico, uf, valor = '0,00') {
  return {
    CNPJ: '17869753000130',
    DADO_INFORMADO: dado,
    SERVICO: servico,
    UNIDADE_DA_FEDERACAO_UF: uf,
    VALORES: valor,
    DATA: data,
    JUSTIFICATIVA: '',
  };
}

test('consolida CAPEX por serviço e data e completa as combinações válidas por UF', () => {
  const resultado = completarDadosRelatorio([
    criarLinha(capex, 'SCM', 'PB', '1.234,56'),
    criarLinha(capex, 'SCM', 'RN', '10,44'),
    criarLinha(receita, 'SVA', 'RN', '650,00'),
  ], [data]);

  const capexScm = resultado.linhas.filter(linha =>
    linha.DADO_INFORMADO === capex && linha.SERVICO === 'SCM' && linha.DATA === data
  );
  expect(capexScm).toHaveLength(1);
  expect(capexScm[0]).toMatchObject({
    UNIDADE_DA_FEDERACAO_UF: 'BR',
    VALORES: '1245,00',
  });
  ['SVA', 'OUTROS'].forEach(servico => {
    const registros = resultado.linhas.filter(linha =>
      linha.DADO_INFORMADO === capex && linha.SERVICO === servico && linha.DATA === data
    );
    expect(registros).toHaveLength(1);
    expect(registros[0].UNIDADE_DA_FEDERACAO_UF).toBe('BR');
  });

  [
    ['SCM', receita],
    ['SCM', trafego],
    ['SVA', receita],
    ['SVA', trafego],
    ['OUTROS', receita],
  ].forEach(([servico, dado]) => {
    const registros = resultado.linhas.filter(linha =>
      linha.SERVICO === servico && linha.DADO_INFORMADO === dado && linha.DATA === data
    );
    expect(registros).toHaveLength(27);
    expect(registros.map(linha => linha.UNIDADE_DA_FEDERACAO_UF).sort()).toEqual([...ufs].sort());
  });

  expect(resultado.linhas.some(linha => linha.SERVICO === 'OUTROS' && linha.DADO_INFORMADO === trafego)).toBe(false);
});

test('recusa tráfego informado para OUTROS em vez de exportar combinação rejeitada', () => {
  expect(() => completarDadosRelatorio([
    criarLinha(trafego, 'OUTROS', 'BR'),
  ], [data])).toThrow('O serviço OUTROS não permite o indicador Tráfego_Dados_Total_MB.');
});
