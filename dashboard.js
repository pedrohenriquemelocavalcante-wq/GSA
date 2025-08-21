$(document).ready(function () {
    // --- URL DO SEU SCRIPT ---
    const SCRIPT_URL = "https://script.google.com/macros/s/AKfycby__ZldVxpb0y68neenGnFTmYkpb1hbtgJkWS1nELxwVgp86cI04qIxqpAP-FOpd1pp/exec";

    let rawData = [];
    let myCharts = {};

    function destruirGrafico(chartId) {
        if (myCharts[chartId]) {
            myCharts[chartId].destroy();
        }
    }

    async function iniciarDashboard() {
        try {
            const response = await fetch(SCRIPT_URL);
            const result = await response.json();
            if (!result.success) throw new Error(result.message);

            rawData = result.data.rawData;
            
            $('#container-principal').html(criarEstruturaHTML());
            
            popularFiltros();
            configurarFiltros();
            updateDashboard();

        } catch (error) {
            console.error("Erro ao iniciar o dashboard:", error);
            $('#container-principal').html(`<h3 style="color:red; text-align: center;">Falha ao carregar dashboard: ${error.message}</h3>`);
        }
    }

    function popularFiltros() {
        const responsaveis = [...new Set(rawData.map(row => row['Responsável']))].filter(Boolean).sort();
        $('#filtro-responsavel').append(responsaveis.map(r => `<option value="${r}">${r}</option>`).join(''));

        const datasUnicas = [...new Set(rawData.map(row => row.Data.split('T')[0]))].sort().reverse();
        $('#filtro-data').append(datasUnicas.map(d => {
            const [ano, mes, dia] = d.split('-');
            const dataFormatada = `${dia}/${mes}/${ano}`;
            return `<option value="${d}">${dataFormatada}</option>`;
        }).join(''));
    }

    function configurarFiltros() {
        $('#filtro-responsavel, #filtro-data').on('change', updateDashboard);
    }

    function updateDashboard() {
        const responsavelSelecionado = $('#filtro-responsavel').val();
        const dataSelecionada = $('#filtro-data').val();

        let filteredRawData = rawData;
        if (responsavelSelecionado !== 'Todos') {
            filteredRawData = filteredRawData.filter(row => row['Responsável'] === responsavelSelecionado);
        }
        if (dataSelecionada !== 'Todos') {
            filteredRawData = filteredRawData.filter(row => row.Data && row.Data.startsWith(dataSelecionada));
        }

        const totalChecklists = filteredRawData.length;
        let totalOtimo = 0, totalBom = 0, totalRuim = 0;
        const contagemRuim = {};

        filteredRawData.forEach(row => {
            Object.keys(row).forEach(header => {
                if (header.toLowerCase() !== 'data' && header.toLowerCase() !== 'responsável') {
                    const resposta = row[header];
                    if (resposta === 'Ótimo') totalOtimo++;
                    else if (resposta === 'Bom') totalBom++;
                    else if (resposta === 'Ruim') {
                        totalRuim++;
                        contagemRuim[header] = (contagemRuim[header] || 0) + 1;
                    }
                }
            });
        });
        
        const topRuim = Object.entries(contagemRuim)
            .map(([item, count]) => ({ item, count }))
            .sort((a, b) => b.count - a.count);

        const totalVerificado = totalOtimo + totalBom + totalRuim;
        const totalPositivo = totalOtimo + totalBom;
        const aderenciaMedia = totalVerificado > 0 ? (totalPositivo / totalVerificado) * 100 : 0;
        const principalDesafio = topRuim.length > 0 ? topRuim[0].item : 'N/A';

        $('#total-checklists').text(totalChecklists);
        $('#aderencia-media').text(`${aderenciaMedia.toFixed(0)}%`);
        $('#principal-desafio').text(principalDesafio).attr('title', principalDesafio);
        $('#total-otimo').text(totalOtimo);
        $('#total-bom').text(totalBom);
        $('#total-ruim').text(totalRuim);
        
        renderizarGraficos(filteredRawData, totalOtimo, totalBom, totalRuim);
        renderizarTabelasResumo(topRuim);
        renderizarTabelaDetalhesDia(filteredRawData, dataSelecionada);
    }
    
    function renderizarGraficos(data, totalOtimo, totalBom, totalRuim) {
        destruirGrafico('evolucaoAderencia');
        destruirGrafico('frequencia');
        destruirGrafico('distribuicaoRespostas');

        const aderenciaPorDia = data.reduce((acc, row) => {
            const dataDia = new Date(row.Data).toISOString().split('T')[0];
            if (!acc[dataDia]) acc[dataDia] = { ok: 0, total: 0 };
            Object.keys(row).forEach(header => {
                if (header.toLowerCase() !== 'data' && header.toLowerCase() !== 'responsável') {
                    if (['Ótimo', 'Bom'].includes(row[header])) acc[dataDia].ok++;
                    if (['Ótimo', 'Bom', 'Ruim'].includes(row[header])) acc[dataDia].total++;
                }
            });
            return acc;
        }, {});
        const labelsEvolucao = Object.keys(aderenciaPorDia).sort();
        const dataEvolucao = labelsEvolucao.map(dia => {
            const { ok, total } = aderenciaPorDia[dia];
            return total > 0 ? (ok / total) * 100 : 0;
        });
        myCharts.evolucaoAderencia = new Chart($('#grafico-evolucao-aderencia').get(0).getContext('2d'), {
            type: 'line', data: { labels: labelsEvolucao, datasets: [{ label: 'Aderência Diária', data: dataEvolucao, borderColor: '#63b3ed', backgroundColor: 'rgba(99, 179, 237, 0.2)', fill: true, tension: 0.4 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: 'Evolução da Aderência', color: '#e2e8f0', font: { size: 16 } } }, scales: { x: { type: 'time', time: { unit: 'day', tooltipFormat: 'dd/MM/yyyy' }, ticks: { color: '#a0aec0' }, grid: { color: '#4a5568' } }, y: { beginAtZero: true, max: 100, ticks: { color: '#a0aec0' }, grid: { color: '#4a5568' } } } }
        });

        const freqPorDia = data.reduce((acc, row) => {
            const dataDia = new Date(row.Data).toISOString().split('T')[0];
            acc[dataDia] = (acc[dataDia] || 0) + 1;
            return acc;
        }, {});
        const labelsFreq = Object.keys(freqPorDia).sort();
        const dataFreq = labelsFreq.map(dia => freqPorDia[dia]);
        myCharts.frequencia = new Chart($('#grafico-frequencia').get(0).getContext('2d'), {
            type: 'bar', data: { labels: labelsFreq, datasets: [{ label: 'Checklists por Dia', data: dataFreq, backgroundColor: '#4fd1c5' }] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    title: { display: true, text: 'Frequência do Processo', color: '#e2e8f0', font: { size: 16 } },
                    // --- ALTERAÇÃO AQUI: Customiza o tooltip para mostrar apenas a data ---
                    tooltip: {
                        callbacks: {
                            title: function(tooltipItems) {
                                const timestamp = tooltipItems[0].parsed.x;
                                const date = new Date(timestamp);
                                return date.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
                            }
                        }
                    }
                    // --- FIM DA ALTERAÇÃO ---
                },
                scales: {
                    x: { type: 'time', time: { unit: 'day' }, ticks: { color: '#a0aec0' } },
                    y: { beginAtZero: true, ticks: { color: '#a0aec0', stepSize: 1 } }
                }
            }
        });
        
        myCharts.distribuicaoRespostas = new Chart($('#grafico-distribuicao').get(0).getContext('2d'), {
            type: 'doughnut',
            data: { labels: ['Ótimo', 'Bom', 'Ruim'], datasets: [{ data: [totalOtimo, totalBom, totalRuim], backgroundColor: ['#48bb78', '#ecc94b', '#f56565'], borderColor: '#2d3748', borderWidth: 4 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', labels: { color: '#e2e8f0' } }, title: { display: true, text: 'Distribuição das Respostas', color: '#e2e8f0', font: { size: 16 } } } }
        });
    }

    function renderizarTabelasResumo(topRuim) {
        const ultimas = rawData.slice(-10).reverse();
        $('#tabela-ultimos-processos tbody').html(ultimas.map(row => `<tr><td>${new Date(row.Data).toLocaleDateString('pt-BR', {timeZone: 'UTC'})}</td><td>${row['Responsável'] || 'N/A'}</td></tr>`).join(''));
        
        const top10Ruim = topRuim.slice(0, 10);
        const tbodyRuim = $('#tabela-top-ruim tbody');
        if (top10Ruim.length === 0) {
            tbodyRuim.html('<tr><td colspan="2" class="texto-informativo">Nenhuma resposta "Ruim" no período.</td></tr>');
        } else {
            tbodyRuim.html(top10Ruim.map(item => `<tr><td>${item.item}</td><td>${item.count}</td></tr>`).join(''));
        }
    }

    function renderizarTabelaDetalhesDia(filteredData, dataSelecionada) {
        const containerDetalhes = $('#container-detalhes-dia');
        const tbodyDetalhes = $('#tabela-detalhes-dia tbody');
        
        if (dataSelecionada === 'Todos') {
            containerDetalhes.addClass('hidden');
            return;
        } else {
            containerDetalhes.removeClass('hidden');
        }

        if (filteredData.length === 0) {
            tbodyDetalhes.html('<tr><td colspan="2" class="texto-informativo">Nenhum registro encontrado para este dia.</td></tr>');
            return;
        }
        
        let detalhesHtml = '';
        filteredData.forEach(row => {
            Object.keys(row).forEach(header => {
                if (header.toLowerCase() !== 'data' && header.toLowerCase() !== 'responsável') {
                    const resposta = row[header] || 'N/P';
                    let classeResposta = '';
                    if (resposta === 'Ótimo') classeResposta = 'resposta-otimo';
                    else if (resposta === 'Bom') classeResposta = 'resposta-bom';
                    else if (resposta === 'Ruim') classeResposta = 'resposta-ruim';

                    detalhesHtml += `
                        <tr>
                            <td>${header}</td>
                            <td><span class="resposta ${classeResposta}">${resposta}</span></td>
                        </tr>
                    `;
                }
            });
        });
        tbodyDetalhes.html(detalhesHtml);
    }
    
    function criarEstruturaHTML() {
        return `
            <div class="dashboard-container">
                <div class="dashboard-header"><h2>Gabarito de Segurança no Armazém</h2></div>
                
                <div class="filtros-container">
                    <div class="filtro-item">
                        <label for="filtro-responsavel">Responsável:</label>
                        <select id="filtro-responsavel"><option value="Todos">Todos</option></select>
                    </div>
                    <div class="filtro-item">
                        <label for="filtro-data">Dia:</label>
                        <select id="filtro-data"><option value="Todos">Todos os Dias</option></select>
                    </div>
                </div>

                <div class="cards-resumo">
                    <div class="card"><h4>Checklists Realizados</h4><div id="total-checklists" class="valor">0</div></div>
                    <div class="card"><h4>Aderência Média</h4><div id="aderencia-media" class="valor">0%</div></div>
                    <div class="card"><h4>Principal Desafio</h4><div id="principal-desafio" class="valor" style="font-size: 1rem;">N/A</div></div>
                    <div class="card card-otimo"><h4>Respostas "Ótimo"</h4><div id="total-otimo" class="valor">0</div></div>
                    <div class="card card-bom"><h4>Respostas "Bom"</h4><div id="total-bom" class="valor">0</div></div>
                    <div class="card card-ruim"><h4>Respostas "Ruim"</h4><div id="total-ruim" class="valor">0</div></div>
                </div>
                <div class="grafico full-width"><canvas id="grafico-evolucao-aderencia"></canvas></div>
                <div class="graficos-container">
                    <div class="grafico"><canvas id="grafico-frequencia"></canvas></div>
                    <div class="grafico"><canvas id="grafico-distribuicao"></canvas></div>
                </div>
                <div class="tables-bis">
                    <div class="table-bi">
                        <h4>Últimos Processos (Geral)</h4>
                        <table id="tabela-ultimos-processos"><thead><tr><th>Data</th><th>Responsável</th></tr></thead><tbody></tbody></table>
                    </div>
                    <div class="table-bi">
                        <h4>Top Itens com Resposta "Ruim" (no filtro)</h4>
                        <table id="tabela-top-ruim"><thead><tr><th>Item do Checklist</th><th>Qtd. "Ruim"</th></tr></thead><tbody></tbody></table>
                    </div>
                    <div id="container-detalhes-dia" class="table-bi hidden">
                        <h4>Detalhes do Dia Selecionado</h4>
                        <table id="tabela-detalhes-dia"><thead><tr><th>Pergunta</th><th>Resposta</th></tr></thead><tbody></tbody></table>
                    </div>
                </div>
            </div>`;
    }

    iniciarDashboard();
});