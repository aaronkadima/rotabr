# ROTA BR | Brasil em Movimento

Simulador educacional de mobilidade e logística. Motor web 3D Babylon.js + Havok, OpenStreetMap/Leaflet, roteamento OSRM e condições meteorológicas Open-Meteo.

O motor OpenSpace3D não é incorporado no navegador: a exportação oficial 1.95 não lista WebGL. O botão Atlas → Exportar cenário GLB usa o serializador Babylon.js para intercâmbio de geometria e materiais com OpenSpace3D. Física, lógica e APIs devem ser implementadas separadamente no editor nativo; não há build nativo nesta entrega.

Produção: branch `main`. Desenvolvimento: branch `develop`. GitHub Pages deve usar GitHub Actions para publicar a raiz e `/dev/`.

Dados cartográficos © OpenStreetMap contributors (ODbL); tiles públicos para uso leve; roteamento público sujeito a disponibilidade. Open-Meteo fornece condições de modelos meteorológicos, não medições em tempo real de pista. Sinalização, tráfego, aderência e missões são simulações educativas, não instruções oficiais de direção. Geometria 3D procedural, sem levantamento de campo. Datas de manutenção não confirmadas devem permanecer desconhecidas.

## Publicação

Em Settings → Pages → Build and deployment, selecione **GitHub Actions**. Em Actions → ROTA BR | DEV + PROD → Run workflow, execute o workflow em main. A raiz recebe main; /dev/ recebe develop. O workflow valida a sintaxe e publica um artefato conjunto. Status de publicação precisa ser conferido no GitHub.

## Limites da versão 0.3

Rotas horizontais reais via OSRM quando disponível; circuito offline explicitamente fictício. Não há altimetria real, rede rodoviária integral ou modelos de carros escaneados. O cenário plano e o tráfego são procedurais. Clima atualizado a cada 15 minutos de simulação ativa. Física de corpo rígido Havok com modelo de tração/frenagem simplificado, não suspensão multibody. As multas e limites são didáticos. Serviço público de tiles/roteamento/meteorologia deve ser substituído por infraestrutura adequada antes de uso comercial ou grande volume. A execução gráfica e os serviços externos precisam de validação em navegador após deploy.

## DEV 0.4

Perfil longitudinal aproximado via Open-Meteo Elevation/Copernicus DEM (90 m), amostragem a cerca de 100 m, interpolação, suavização e limite de inclinação de 12%. Não é levantamento do pavimento; pontes e túneis podem divergir do DEM, e a missão Rio–Niterói permanece esquemática. A malha física segue a geometria longitudinal; laterais procedurais. Inclinação afeta tração/frenagem no modelo simplificado; não é suspensão física independente. Índice espacial de segmentos e fusão de marcações reduzem trabalho de CPU e chamadas gráficas. Copernicus DEM via https://open-meteo.com/en/docs/elevation-api. O perfil plano é identificado quando o serviço falha. PROD permanece 0.3 até validação funcional da DEV.

## DEV 0.5 — veículos e iluminação

Carrocerias loft com seções transversais e proporções por categoria, materiais PBR com verniz, rodas detalhadas e esterçamento dianteiro. Faróis automáticos conforme clima/horário, tecla L alterna auto/on/off; luz de freio e setas piscantes. Reflexos via ambiente HDR Babylon.js (CDN). Suspensão por roda: mola-amortecedor com força vertical aplicada ao chassi via Havok; contato aproximado pela superfície longitudinal da rota, não um sistema multibody com pneus físicos. Rodas importadas em GLB não são animadas. No Atlas, importe arquivo GLB local de até 40 MB; o modelo é ajustado proporcionalmente à caixa métrica da categoria, com orientação local +Z; botão restaura modelo procedural. Sem envio do arquivo a servidor. Use modelos autorizados. Não foram incluídos modelos comerciais de terceiros. Validação por mocks de geometria, equilíbrio estático, esterçamento, ausência de contato no ar e IDs DOM; não substitui execução WebGL. PROD permanece 0.3. Publicação conjunta a partir de main, checkout develop; para atualizar DEV sem alterar PROD use workflow_dispatch na main ou commit de publicação.

## DEV 0.6 — correção de partida e infraestrutura

- O motor WebGL é servido localmente a partir do artefato Pages, com WASM Havok local. Havok inicializa em paralelo; treino imediato usa cinemática simplificada sem Havok e sem consultar rota/DEM. Falha de Havok na missão tenta modo compatível. Mapa, clima e infraestrutura não bloqueiam o circuito de treino.
- Roteamento externo limitado a 6,5 s; DEM a 5,5 s e até 90 pontos. Fallback identificado; dados DEM ficam mais espaçados nas rotas longas. O estado do motor aparece no cabeçalho.
- Overpass consulta raio de 550 m, até 180 elementos, atualização por deslocamento de 650 m, cache de até três lotes. Edificações por contornos OSM e alturas cadastradas/estimadas; pontes, passarelas, ferrovias, portais de túneis, postos e pedágio usam representação procedural. Sem modelagem de detalhamento estrutural, topologia de cruzamentos, túneis escavados ou colisões de edifícios. Não é inventário completo; OSM sujeito a cobertura e disponibilidade. O modo compatível não simula suspensão física nem colisão de alta fidelidade.
- Workflow da main monta PROD e DEV, baixa dependências para o artefato e exige teste Chromium de início do treino e aceleração. Teste não certifica Havok, serviços externos ou realismo visual. Fonte OSM © contributors (ODbL); consulte https://www.openstreetmap.org/copyright. Produção anterior preservada.

## DEV 0.7 — curvas e circulação

O road.js filtra ruído cartográfico (tolerância de 1,2 m), arredonda vértices por curvas quadráticas limitadas, amostra a trajetória e compartilha tangentes entre pavimento, marcações e veículos. É aproximação do eixo OSM, não projeto geométrico de estrada; interseções, curvas extremamente fechadas e desníveis ainda podem exigir correção manual. A condução assistida (padrão) segue o eixo com deslocamento lateral por A/D, limita a largura do veículo às bordas, antecipa curvas e bloqueia sobreposições aproximadas com tráfego. Usa cinemática, sem suspensão dinâmica Havok. Desmarque assistência para direção livre, com Havok se disponível. AI usa transformações cinemáticas unitárias, faixas opostas, distância de segurança, frenagem antecipada e reaparecimento apenas quando a entrada está livre. Não há simulação física completa de impactos entre AI e jogador; cruzamentos e tráfego real ainda não são reproduzidos. Testes numéricos de 120 s e teste Chromium de condução/limites/transformações integram o workflow. PROD 0.3 preservada até validação.

## DEV 0.8 — navegação, sinais e geometria transversal

OSRM fornece manobras, nome/ref da via e instruções aproximadas. Overpass consulta em raio de 450 m sinais e vias; limites numéricos cadastrados são associados somente a trechos próximos e alinhados à trajetória. Número de faixas e sentido único são exibidos quando disponíveis, mas o corredor 3D continua com duas faixas esquemáticas; as conexões laterais são visuais, não há roteamento livre nem reprodução completa de rotatórias/trevos. Não se inferem restrições legais ausentes. Sinais OSM têm localização aproximada e não geram multa por avanço/parada; os ciclos semafóricos são simulados. O treinamento offline inclui parada, preferência, limite de 30/50 km/h e semáforo com pontuação e multas fictícias; carros param diante do vermelho didático. Inclinação transversal estimada de até ±5%, baseada na curvatura e não em levantamento do pavimento. Não substitui instrução de trânsito. Fontes https://wiki.openstreetmap.org/wiki/Traffic_sign e https://project-osrm.org/docs/v26.6.1/http. Testes de regras, limites de velocidade, fases, frenagem e superelevação executados por Node; smoke Chromium continua obrigatório.

## DEV 0.9 — Mapa geográfico 3D

MapLibre GL JS 4.7.1, Three.js 0.160.1, OpenFreeMap Liberty (OpenStreetMap/OpenMapTiles) e AWS Open Data Terrain Tiles em Terrarium. O mapa ocupa a tela do jogo; veículos 3D métricos em camada customizada usam coordenadas da simulação, câmera segue o jogador, pontos de missão georreferenciados. Controles de estilo natural/urbano/noturno, extrusão de edifícios, relevo (0,5–1,8×) e rota. O mapa não é Google Street View, não possui fotos panorâmicas nem malha fotogramétrica; alturas de edifícios podem ser estimadas. DEM representa superfície de terreno, não tabuleiros, túneis ou altimetria rodoviária. O relevo visual não altera a física do jogo (perfil anterior continua). Traçado OSRM suavizado, faixas e tráfego simulados, podem divergir do eixo cartográfico. A geometria de veículos no mapa é procedural, sem sincronizar GLB personalizado; modo local preserva esse recurso. Dependências locais no artefato, tiles externos sujeitos a disponibilidade. Fallback para mundo local quando mapa não inicia; circuito fictício não abre mapa geográfico. Teste de navegador usa respostas controladas de rota, estilo e DEM; não valida serviços externos nem fotorrealismo. Créditos: OpenFreeMap © OpenMapTiles Data from OpenStreetMap; AWS Open Data/Mapzen terrain; https://openfreemap.org/ ; https://registry.opendata.aws/terrain-tiles/ ; https://maplibre.org/.

## DEV 0.10 — serviços e mobilidade

Radares didáticos com aferição de velocidade na passagem, postos de abastecimento e policial simulados, viaturas, ambulâncias, ciclistas, patinetes e pedestres com posições e movimentos gerados pelo jogo. Ambulâncias e viaturas em circulação usam o planejador de tráfego existente; os demais agentes móveis usam deslocamento longitudinal nas laterais da pista, não uma rede real de calçadas ou ciclovias. Alertas de proximidade são educativos; não são dados em tempo real de fiscalização ou emergências. Modelos procedurais são renderizados no mapa MapLibre e no cenário Babylon. O mapa recebe uma superfície rodoviária simulada de 7,2 m com bordas e eixo coerentes com a trajetória; não é largura medida nem reproduz necessariamente a sinalização de cada rua. Cockpit em sobreposição com velocímetro, volante e faixa; não é interior 3D fotogramétrico. P pausa/continua, N reinicia, Q encerra, R recupera o veículo, V alterna câmera. Testes de atores e radares e smoke Chromium com pausa e cockpit. PROD preservada até validação.

## DEV 0.11 — transporte coletivo e travessias

O circuito de treinamento inclui passagem em nível, cancelas com aviso sonoro (som ativado), composição ferroviária animada, travessia de pedestres e metrô elevado esquemático. As cancelas aguardam a liberação da área ocupada antes do início do ciclo de travessia; o planejador bloqueia a circulação de IA e a condução assistida em ambos os sentidos. O modo livre exige frenagem manual e não tem colisão ferroviária de alta fidelidade. Nos corredores reais, eventos ferroviários e de travessia são associados a nós OSM próximos da rota, se a consulta Overpass responder; orientação e operação são aproximadas e simuladas, não dados de horários reais. Ônibus urbanos compartilham o planejador de tráfego, paradas simuladas de cinco segundos, abrigos procedurais, sem embarque de passageiros ou linhas reais. Metrô elevado apenas no treinamento, sem condução ferroviária pelo jogador. Relógio de eventos congela durante pausa. Testes unitários e smoke Chromium; PROD preservada.

## DEV 0.12 — cockpit vetorial

Arte original em SVG por camadas, inspirada na referência do usuário: painel, instrumentos analógicos, volante animado, portas, console, ventilação, alavanca, retrovisores e limpadores. `design/cockpit.svg` é o desenho editável de referência; `cockpit.js` monta o SVG e vincula velocidade, energia, setas, cinto, faróis, direção, marcha simplificada e chuva. J alterna limpadores auto/on/off; V alterna câmera. Os retrovisores apresentam monitoramento esquemático de veículos traseiros, não reflexões ópticas da cena. RPM e marcha são aproximações, não modelo de transmissão; cockpit genérico de automóvel, ainda não específico para cada categoria. Câmera geográfica deslocada lateralmente para o motorista; proteção de edifícios permanece ativa. Rive e Babylon GUI Editor foram avaliados como ferramentas de autoria, mas esta versão usa SVG nativo, sem runtime Rive. Testes de instrumentos e navegador incluídos.

## DEV 0.13 — visão traseira e serviços

Retrovisores central e laterais representam estrada e tráfego por projeção em perspectiva de coordenadas métricas da simulação (atualização ~8 Hz). Não são reflexões ópticas ou renderizações da cena completa. B verifica zonas cegas distintas por lado; é um auxílio didático, não detecção real. Pedágio de R$ 8 fictício e pesagem estimada de veículo/carga são interações do circuito de treinamento, realizadas com E em baixa velocidade; não representam tarifas, limites ou massas aferidas. Pontos de serviço OSM próximos à rota são avisos informativos quando registrados como nós, sem cobrar tarifas reais nem inventar localização. Testes unitários e Chromium incluídos. PROD preservada.

## DEV 0.14 — interiores por categoria

Cinco layouts SVG selecionados automaticamente com o veículo: hatch, caminhonete diesel, van elétrica, caminhão diesel e motocicleta elétrica. Os painéis compartilham as ligações de velocidade, energia, proteção, direção, setas e retrovisores. Diesel tem escala de conta-giros diferenciada; veículos elétricos têm indicador de potência estimada, não aferição em kW. Motocicleta tem guidão, capacete, laterais abertas e não possui limpadores. Câmera local e cartográfica usam perfis de posição ocular em metros (valores estimados, não modelos de fabricantes). Instrumentos auxiliares explicitamente decorativos. Retrovisores continuam esquemáticos, interiores vetoriais, não malhas 3D físicas. Testes de cinco layouts e missão de moto em Chromium; PROD preservada.

## DEV 0.15 — materiais e ambiente

Biblioteca gráfica procedural original (`visuals.js`): seis texturas determinísticas de 256×256, mapas de normais gerados a partir dos padrões e variações de dia/noite. Babylon usa materiais PBR com albedo/normal para asfalto, acostamentos, solo, troncos e folhagem; árvores locais usam instâncias e copas compostas. MapLibre recebe padrões de pavimento e fachada nos estilos Natural, Urbano e Noturno, iluminação ajustada ao clima, e árvores 3D nos nós OSM `natural=tree` próximos ao percurso quando retornados pelo Overpass. Altura estimada se não cadastrada. Padrões de fachada são decorativos, não fotografias ou fachadas reais; vegetação do cenário local é sintética. Three.js usa clearcoat em pinturas, detalhes de rodas e carrocerias. A opção Detalhes gráficos desativa padrões e árvores cartográficas sem desativar o mapa ou a condução. Testes de geração determinística e integração Chromium com respostas controladas. PROD preservada.

## DEV 0.15.1 — correção de fluidez e condução

Assistência lateral independente da frenagem em curvas e travessias. Por padrão, velocidade manual; T alterna frenagem assistida durante a condução, ou use a caixa de seleção na garagem. Em modo manual, curvas não impõem mais teto automático de velocidade; travessias bloqueadas geram alerta/infração didática em vez de parada automática. A prevenção de sobreposição com outros carros continua, assim como resistência, inclinação, aderência, velocidade máxima do veículo e multas. Não existe ainda colisão física completa com trens/pedestres. Cockpit local usa posição ocular direta, sem atraso de interpolação. O passo simplificado usa subpassos de até 1/30 s e recupera até 250 ms por quadro; Havok mantém sua integração própria. Atualizações pesadas de interface e retrovisores desacopladas, cache de elevação e limitação de reprocessamento cartográfico. Indicador FPS aproximado. Teste unitário de curva sem frenagem e teste de avanço real no cockpit local e geográfico (dados controlados). Não constitui garantia de FPS em todos os dispositivos. PROD preservada.

## DEV 0.16 — logística marítima

Nova missão local **Terminal marítimo · balsa (didático)**: percurso fictício de 1,28 km, canal esquemático de 220 m, terminais, píeres, contêineres, guindastes e balsa animada. Coleta da encomenda antes do embarque, parada junto ao píer e E; embarque de 4 s, travessia de 30 s e desembarque de 4 s de tempo simulado. O veículo é transportado automaticamente sobre o convés; o jogador volta a dirigir no desembarque. A missão usa assistência lateral e física simplificada; não há tráfego rodoviário de IA nesta missão, nem controle da embarcação, ondas físicas, operação de guindastes ou reprodução da travessia Santos–Guarujá. O corredor portuário real de Santos permanece rodoviário e inalterado. O minigps identifica o percurso fictício. Teste unitário de toda a sequência, smoke Chromium de inicialização e aproximação. Correções de fluidez, cockpit e velocidade manual da 0.15.1 preservadas. PROD preservada.

## DEV 0.17 — origem e destino personalizados

Selecione **Rota personalizada · origem e destino** na garagem. Informe latitude e longitude decimais, selecione pontos sobre vias no mapa Leaflet ou use o catálogo local das 27 capitais (centros aproximados, não geocodificação de endereços). É possível inverter os pontos. Validação preliminar de coordenadas por caixa geográfica brasileira (não teste da fronteira nacional), distância direta mínima de 200 m e máxima de 65 km; roteamento efetivo continua limitado a 65 km pela validação de geometria OSRM/Valhalla. Coordenadas de origem/destino podem ser ajustadas pelo roteador dentro da tolerância existente de 800 m. Missão de entrega personalizada com recompensa fictícia calculada pela distância do percurso; limite de referência didático de 50 km/h até metadados OSM. Cache local separado por par ordenado de coordenadas. Não há geocodificação externa nem dados fictícios substituindo rota real indisponível. Os serviços de roteamento e mapas dependem de disponibilidade externa. Corredores predefinidos e missão de balsa preservados. Testes unitários e Chromium com rota controlada; PROD preservada.

## DEV 0.18 — Atlas nacional de infraestrutura

Acesse pelo botão Atlas, tecla M ou pela garagem. Consulte o centro aproximado de uma das 27 capitais, coordenadas ou posição do jogador em percurso real; raio de 1,2, 3 ou 5 km. Classifica pontes, viadutos, passarelas, pontes ferroviárias, túneis, ferrovias, rodovias, estações, portos, balsas, barragens e serviços rodoviários. Consulta Overpass limitada a 250 elementos, sem cobertura nacional exaustiva; vias e relações representadas por pontos centrais aproximados. Filtro por categoria e pesquisa de nome/referência/operador, ficha com tags existentes, link OSM original, exportação GeoJSON da seleção filtrada. Datas e características ausentes não são inferidas; manutenção e inspeção não confirmadas. Cache de sessão de cinco minutos e cancelamento ao fechar. Sem dados sintéticos em consultas reais. Testes unitários e Chromium com registros controlados. PROD preservada.

## DEV 0.18.1 — painel digital e mobile

Interface de condução unificada: barra superior compacta (Missões, Pausar, Câmera, Atlas, engrenagem), painel digital inferior com velocidade, limite, energia, GPS com seguimento, navegação, temperatura e horário, operação e FPS. Configurações, diagnóstico e detalhes da missão em diálogos que suspendem a condução e limpam entradas; dados de missão e cartografia preservados. Controles por toque separados em direção à esquerda, pedais à direita e botões C/E. Controle por ponteiros independentes, captura, cancelamento e liberação segura. Cockpit SVG com preservação de proporção e alinhamento inferior; estilos responsivos em retrato/paisagem. Qualidade automática escolhe leve para ponteiro coarse/tela estreita (detectada no carregamento): redução de resolução, frequência cartográfica, sombras e desativação inicial de relevo, detalhes e edifícios; opção completa e ajustes individuais no diálogo. Não é garantia de FPS em todos os aparelhos; não muda a geometria validada. Testes de entradas simultâneas e Chromium em desktop e viewport móvel emulado com dois toques reais via CDP, rotação de viewport e screenshots. Não testado ainda em aparelho físico. PROD preservada.

## DEV 0.19 — carreira e gestão logística

Correção da regressão 0.18.1: limpar entradas antes de fechar configurações, não no evento assíncrono de fechamento. Carreira disponível na garagem e nas configurações. Níveis Aprendiz (0 XP), Motorista (100 XP), Operador logístico (350 XP) e Especialista (800 XP). XP por entrega, extensão percorrida aproximada e bônus sem infrações; custos de energia, serviços e multas contabilizados durante a operação. Histórico das últimas 30 operações concluídas/interrompidas; saldo anterior do jogo preservado, estatísticas da carreira começam nesta versão. Dados locais no navegador, sem sincronização, sem retomada de contratos ativos após recarregar. Exame teórico de cinco questões e prática de treinamento concluída sem multas com cinto/capacete na coleta e entrega; certificado exclusivamente didático, não equivale a CNH nem restringe modo livre. Testes de contabilidade, persistência, avaliação e regressão gráfica. PROD preservada.

## DEV 0.20 — exploração livre por trechos

Na garagem, escolha Exploração livre · rotas reais. Sem coleta, recompensa de entrega ou XP. Navegue até o destino ou pare em qualquer ponto e pressione Destino no painel. O planejador usa a posição projetada sobre o eixo da via, mantém o veículo e permite selecionar outro destino. Rota seguinte é consultada e validada antes de desmontar a anterior; origem roteada deve ficar a até 100 m do ponto selecionado, mais o deslocamento inicial de 6 m. Quando a consulta falha, a operação anterior permanece; não há continuidade garantida se a montagem 3D subsequente falhar. Energia e cinto/capacete são preservados, com transição de carregamento e nova cena, não streaming contínuo. Sessão mantém número de trechos, distância aproximada e últimos 20 destinos em memória; não persiste após recarregar. Rotas de até 65 km, dependentes de OSRM/Valhalla e OSM. Sem bônus de carreira e sem navegação marítima livre. Multas e abastecimento permanecem. Testes unitários e Chromium com dados controlados. PROD preservada.

## DEV 0.21 — garagem pessoal

Acesse Meus veículos pela garagem ou configurações. Hatch inicial próprio; motocicleta R$ 1.200, caminhonete R$ 2.800, van R$ 3.500, caminhão R$ 6.500 (valores fictícios). Todas as categorias continuam disponíveis gratuitamente por empréstimo didático, inclusive na exploração. Aquisições e manutenção somente fora de operações ativas. Carteira e propriedade armazenadas juntas no registro local de saldo; quilometragem aproximada e condição dos veículos próprios persistem no navegador, com gravação periódica a cada 15 s simulados, fim de missão e pagehide. Desgaste proporcional à distância, com fatores didáticos de umidade, saída da pista e frenagem; manutenção restaura 100% e custa proporcionalmente ao desgaste. Não é diagnóstico mecânico, não simula falhas ou altera a velocidade. Despesas patrimoniais descontadas do saldo, não do contrato logístico; sem venda, seguro ou financiamento. Testes unitários e navegador desktop/mobile. PROD preservada.

## DEV 0.22 — empresas e contratos logísticos

Acesse Minha empresa na garagem ou configurações. Criação gratuita de uma empresa fictícia local, nome de até 60 caracteres. Vinculação opcional de veículos próprios à frota empresarial, fora de uma operação. Cinco contratos predefinidos associados aos corredores existentes (Rio, Serra, Santos, balsa didática e treinamento), cada qual com categorias de veículo compatíveis e bônus único de R$ 60–320 fictícios, além da recompensa normal. Preparar contrato seleciona corredor e veículo; confirmar Iniciar operação. Despesas de energia, serviços e multas são atribuídas à empresa sem nova cobrança; receitas incluem recompensa e bônus, que é creditado uma só vez. Contratos interrompidos podem ser repetidos. Histórico das últimas 30 operações empresariais. Saldo, propriedade, empresa e conclusão dos contratos persistem juntos no navegador; contrato ativo não é retomado após recarregar. Sem contratação de funcionários, entregas autônomas, banco, multiplayer, clientes reais ou sincronização. Exploração e operações comuns permanecem livres. Testes unitários de contabilidade e bônus, smoke de preparação, início e cancelamento; corrigida também a preparação do saldo de teste da garagem antes da inicialização. PROD preservada.

## DEV 0.23 — viagens interestaduais por etapas

Na garagem, escolha Viagem interestadual · por etapas, duas capitais do catálogo (centros aproximados) e Consultar percurso completo. O planejador consulta geometria integral OSRM, valida endpoints, continuidade e distância de até 1.500 km, e divide a geometria nos próprios vértices em etapas de aproximadamente 45 km, cada qual validada pelo limite de 65 km existente. Não cria trajetos fictícios se a consulta falhar. Rejeita balsas quando identificadas nas instruções do roteador. Limite de referência de 80 km/h é didático, não informação legal de toda a rota. Inicie a primeira etapa; pare na zona azul, pressione E, depois Próxima etapa no painel. Veículo, energia e proteção mantidos entre etapas; há carregamento de nova cena e pequenos deslocamentos entre zona de chegada e ponto de partida. Sem streaming contínuo, sem instruções de manobras detalhadas do roteiro completo (navegação de trecho), sem persistência do itinerário após recarregar ou encerrar, sem entregas ou bônus de carreira neste modo. As etapas usam dados reais quando disponíveis; os testes de navegador usam uma resposta de roteamento controlada. PROD preservada.

## DEV 0.24 — malhas automotivas e níveis de detalhe

`models.js` é uma biblioteca original de geometria procedural compartilhada pelos motores Babylon.js e Three.js. Carrocerias, cabines e tetos passam a usar seções transversais arredondadas com interpolação cúbica limitada nos perfis longitudinais da qualidade completa; pneus possuem perfil de banda/ombro/flanco, em vez de cilindros simples. Acrescentados frisos, marcadores laterais, refletores, juntas de portas, nervuras de carga e garfos da moto. Rodas com número de raios dependente da categoria e qualidade. Perfil completo para veículo do jogador na qualidade completa, malhas leves para tráfego e modo econômico; no mapa, alteração de qualidade reconstrói a malha do jogador; no cenário local, a malha é definida ao iniciar a missão. As dimensões métricas e os cascos de colisão existentes são preservados. Não são modelos CAD, GLB de fabricantes, interiores 3D completos ou reconstruções fotorrealistas; a interface vetorial do cockpit é preservada. Testes de topologia, ausência de triângulos degenerados, dimensões, detalhes e integração dos dois motores. Smoke encerra a página desktop antes do teste mobile para liberar recursos WebGL, mantendo a validação de dois dedos e aumentando o timeout de navegação mobile. PROD preservada.

## DEV 0.25 — ferrovia e navegação

Acesse **Condução ferroviária e marítima** na garagem ou **Ferrovia e navegação** nas configurações. Dois laboratórios 3D independentes: trem regional de três carros em via fictícia de 1,8 km com duas estações; balsa de passageiros em canal fictício de 800 m com boias e terminal. Aceleração e frenagem manuais, marcha a ré, paradas a ±9 m do alvo com velocidade inferior ou igual a 0,25 m/s e quatro segundos de embarque/desembarque. Balsa exige alinhamento lateral até 5 m e rumo até 12° para a atracação; direção manual limitada a ±40°, canal com limite físico simplificado. Velocidade em km/h para trem, nós para balsa. Controles por teclado W/S, Espaço, E, P, V e A/D para balsa, e toque simultâneo independente. Câmeras externa, frontal e panorâmica. Cena rodoviária suspensa enquanto laboratório aberto; motor auxiliar liberado ao fechar. Cenários procedurais fictícios e separados de carreira, sem roteamento ferroviário/marítimo real, sinais ferroviários operacionais, correntezas, ondas físicas, cabine interna detalhada ou credenciais profissionais. Missão multimodal rodoviária anterior preservada. Testes numéricos completos e smoke mobile de movimento, pausa e navegação. PROD preservada.

## DEV 0.26 — informações de condução e trânsito

Painel digital: alerta frontal por projeção na direção do veículo (alcance de 120 m, distância entre superfícies e tempo aproximado até colisão), veículos/atores/cancelas simulados, aviso normal, atenção ou crítico. Não é sensor físico, não detecta todos os objetos do mapa nem aciona frenagem automática. Tempo e distância acumulados durante simulação ativa; preservados na continuidade da exploração/viagem, congelados na conclusão. ETA estimada por velocidade média, limite de referência, intensidade do trânsito e filas; previsão de chegada no horário de Brasília. Pico automático dias úteis 7–10h e 17–20h; opção normal/pico nas configurações. Densidade inicial de tráfego maior, velocidade de IA reduzida e gargalo local; nenhuma nova limitação da velocidade do jogador. Alterar horário durante trecho modifica velocidades da IA, quantidade de veículos só na próxima inicialização. Rotas no painel consulta OSRM com alternatives=true a partir da posição atual até destino do trecho, valida geometria até 65 km, lista distância, tempo-base e cenário simulado. Seleção apenas em exploração livre, parado, com nova cena após confirmar; demais modos permitem comparação. Sem dados de trânsito ao vivo, sem garantia de alternativas e sem alteração automática de rota. Testes unitários e navegador com respostas controladas. PROD preservada.

## DEV 0.27 — funcionários e despachos autônomos

Acesse Minha empresa > Motoristas e despachos autônomos. Contrate até cinco motoristas fictícios por R$ 80 cada. Despache um motorista livre e um veículo próprio vinculado e compatível, com condição mínima de 25%, fora de uma operação ativa do jogador. Três serviços administrativos acelerados: urbano (8 km, 90 s, R$ 160 receita / R$ 65 custo), regional (24 km, 180 s, R$ 340 / R$ 145), industrial (42 km, 240 s, R$ 620 / R$ 285). Valores, durações e distâncias fictícios. Custos debitados no despacho, receita creditada uma vez na conclusão; veículo e motorista reservados durante a operação. Quilometragem e desgaste adicionados à frota na conclusão, receita e custo à contabilidade empresarial. Estado persistido no mesmo registro local do saldo; operações vencidas são liquidadas na abertura do jogo ou durante sua execução, sem serviço em segundo plano nem execução em servidor. Histórico de 30 entregas autônomas. Sem movimentação 3D, rastreamento geográfico, demissão, salários periódicos ou sincronização entre dispositivos/abas. Não altera a assistência à condução da 0.26. Testes unitários e smoke de despacho/reserva. PROD preservada.

## DEV 0.28 — ocorrências rodoviárias dinâmicas

Três ocorrências didáticas por trecho de pelo menos 500 m: obras, veículo avariado e objeto na pista, ativadas quando o jogador se aproxima (45–260 m) e sem veículo de IA próximo ao ponto de bloqueio. Duração de 65, 50 e 35 segundos simulados, respectivamente. Cones, sinalização temporária, barreira, veículo com luzes intermitentes e detritos renderizados em Babylon/Three. GPS marca a ocorrência ativa; painel mostra nome, distância e velocidade sugerida, integrada ao alerta frontal; alerta sonoro quando som ativo. IA para no sentido bloqueado, forma fila e volta a circular após liberação. Jogador mantém controle manual: em modo guiado, evita sobreposição com obstáculo somente no contato geométrico; modo físico livre não tem colisores específicos dessas ocorrências. Configuração automático (rotas reais), ativo (inclui treinamento) ou desativado, aplicada ao iniciar missão; balsa excluída. Eventos e limites sugeridos são fictícios, não registros reais de obras nem restrições legais; sem desvio automático ou sinalização de contrafluxo. Testes de ativação, bloqueio, fila e liberação. Corrigido teste da garagem que contava cartões ocultos de rotas alternativas. PROD preservada.

## DEV 0.29 — dinâmica veicular

`dynamics.js` contém parâmetros didáticos por categoria (entre-eixos, altura do CG, bitola, distribuição estática, tração, repartição de frenagem e resistências ao rolamento e ao avanço). Aderência seca de referência μ=0,86; pista totalmente molhada reduz μ em 48%, fora da pista μ=0,42 antes da correção de umidade. Transferência longitudinal e lateral de carga aproximadas, orçamento de aderência combinado longitudinal/lateral com prioridade ao freio manual, resposta direcional limitada pela força lateral disponível, inclinação visual e efeitos de declive. Painel de aderência relativa e diagnóstico de distribuição de carga, aceleração, demanda de aderência e distância estimada de parada em linha reta (reação convencional de 0,9 s). Configuração automática com clima ou condição seca/molhada didática; a seleção manual modifica a aderência, não substitui os dados meteorológicos ou a aparência da chuva. O modo guiado continua preso à geometria da via e não reproduz derrapagem livre; direção livre usa modelo planar simplificado, sem calibração de pneus, ABS/ESC completos, aquaplanagem, tombamento realista ou ensaios de fabricante. Sem nova frenagem automática: preservada a opção preexistente de assistência em curvas e a prevenção de sobreposição. Testes numéricos de frenagem seca/molhada, carga, forças combinadas, rampa e parada; teste Chromium de configuração e condução manual. PROD preservada.

## DEV 0.29.1 — correção do alerta de aproximação

Faixa exclusiva de 26 px no topo do painel digital, com estado livre, veículo à frente, atenção em amarelo ou aviso crítico em vermelho; distância e tempo até possível colisão quando aplicável. No modo guiado, a posição longitudinal e lateral na via substitui a projeção tangencial para veículos e bloqueios alinhados à rota, inclusive em curvas; objetos transversais ainda usam projeção espacial. Avisos de aproximação a partir de 18 m (ou limiar dependente da velocidade/TTC), críticos a partir de 5 m (ou limiar dependente da velocidade/TTC), priorização por gravidade; sinal sonoro quando som habilitado. Não introduz frenagem automática. Verificações unitárias de curvas, faixa vizinha, veículo parado e prioridade; smoke de detecção real de veículo em circuito controlado e faixa dentro dos limites do painel em desktop e mobile retrato/paisagem. O sensor é didático, sem detecção de todos os objetos cartográficos. PROD preservada.

## DEV 0.30 — sensores laterais e traseiro

Faixa digital compacta E / radar frontal / D / TR, sem aumento de altura. Distância aproximada entre cascos de veículos/obstáculos, zonas laterais até 12 m atrás e 3 m à frente dos cascos, alerta crítico quando a seta aponta para uma zona ocupada ou há proximidade extrema. Radar traseiro até 65 m entre centros com classificação por distância e TTC de aproximação; veículos em sentido oposto são excluídos do radar traseiro. Aviso FAIXA no modo guiado a partir de 18 km/h, quando o casco atinge a borda da faixa de referência direita sem seta correspondente. Modelo didático, não reconhece marcações reais nem intenção do motorista; não adiciona frenagem automática ou correção de direção. Retrovisores esquemáticos existentes preservados. PROD preservada.

## DEV 0.31 — tráfego com antecipação de sinalização

IA rodoviária usa memória por veículo e por evento: PARE exige um segundo de imobilização antes da linha de retenção; preferência reduz a velocidade para aproximadamente 16 km/h; semáforo amarelo decide parar conforme distância de frenagem e reação didáticas e mantém a decisão enquanto amarelo; vermelho mantém fila até liberação. Limites menores são antecipados até 180 m, e a desaceleração normal da IA considera aderência. A prevenção geométrica de sobreposição continua podendo interromper o movimento imediatamente, sem dinâmica de impacto. Testes numéricos de parada e retomada, fila, amarelo, preferência e limites. Não adiciona tráfego transversal, lógica de semáforos de interseções reais nem ultrapassagens automáticas: o corredor atual tem uma faixa por sentido e não contém topologia ou visibilidade suficientes. PROD preservada.

## DEV 0.32 — rodovia de quatro faixas experimental

Nova missão offline na garagem: rodovia fictícia de aproximadamente 2,4 km, duas faixas por sentido com 3,6 m cada, eixo amarelo contínuo, divisórias brancas descontínuas, acostamento e envelope de colisão ampliados no simulador local. O jogador muda de faixa manualmente; a IA circula em faixas fixas independentes com filas e reaparecimento separados. O alerta de faixa passa a usar o centro da faixa mais próxima do sentido de referência. O circuito não possui cruzamentos, serviços laterais, pedestres ou ocorrências dinâmicas, para isolar o teste da geometria. Não modifica as rotas OSM existentes nem infere quantidade real de faixas. Retrovisores esquemáticos ainda usam a largura anterior. Sem ultrapassagem autônoma ou barreira central física. PROD preservada.

## DEV 0.33 — ultrapassagens autônomas experimentais

Somente na rodovia didática de quatro faixas: IA reserva origem e destino, verifica folgas e velocidades relativas à frente e atrás, sinaliza por 0,8 s antes de iniciar deslocamento lateral suave de 3 s. Após a manobra, aguarda intervalo mínimo antes de retornar à faixa direita quando livre. Mudanças são bloqueadas em curvas mais fechadas, baixa aderência, extremidades e alvo ocupado; a reserva permanece durante o deslocamento. Retrovisores esquemáticos passam a mostrar quatro faixas neste circuito. Contador de mudanças para a esquerda (não contagem certificada de ultrapassagens completas) e estados disponíveis no diagnóstico DEV. Modelo didático conservador, sem garantia física de colisão zero se o jogador invadir a zona durante a manobra; rotas reais e PROD inalteradas.

## DEV 0.34 — circulação transversal didática

O semáforo do circuito urbano offline controla um cruzamento com dois veículos transversais em sentidos opostos. Entrada somente no início do vermelho principal e se a área estiver desocupada; barreiras lógicas nos dois sentidos da via principal até a liberação, com passagem transversal de 7,5 s. Veículos 3D, detecção de proximidade, indicação de trânsito transversal e proteção geométrica no modo guiado. Testes unitários e Chromium do ciclo, ocupação e bloqueio. Não adiciona rotatórias, conversões ou incorporação de vias secundárias nesta versão; não representa semáforos reais de OSM nem garante colisão zero no modo livre. PROD preservada.

## DEV 0.35 — rotatória didática experimental

Nova missão offline com ilha central de raio aproximado de 18 m, anel pavimentado, entrada secundária, via de sentido único e saída guiada predefinida. O motor reserva temporariamente a área de circulação para o veículo secundário após verificar a ocupação, forma fila na entrada principal e libera novamente após o veículo limpar a saída. O veículo secundário percorre uma trajetória tangente, semicircular e de saída; sensores usam coordenadas métricas do ator. Modo guiado e frenagem assistida inicialmente obrigatórios. É um exercício conservador de prioridade com reserva integral, não uma microssimulação de rotatória multifaixa; ainda não há escolha de saídas, fluxo simultâneo de várias entradas ou rotatórias reais OSM. Testes unitários e Chromium adicionados. PROD 0.7 preservada.

## DEV 0.36 — acessos rodoviários experimentais

Missão offline reta com duas faixas por sentido e faixa auxiliar positiva de 3,6 m, aceleração entre 140 e 480 m e desaceleração entre 800 e 1150 m. Veículos autônomos dedicados entram a 5 m/s, avaliam o espaço e a velocidade relativa, sinalizam e incorporam suavemente à pista principal; a entrada pode parar antes do fim da faixa. Veículo de saída verifica a faixa auxiliar, desacelera e sai da simulação, retornando ao início da pista quando houver espaço. Navegação do painel indica os acessos. Primeira etapa: jogador permanece no corredor principal no modo guiado; sem ramificações dirigíveis, sem acesso real OSM ou garantia física de colisão zero. Testes unitários e Chromium adicionados. PROD preservada.

## DEV 0.37 — ramificação dirigível experimental

No cenário offline Acessos rodoviários, A/D (ou setas de toque) agora permitem acessar as faixas auxiliares. Na saída, após entrar na faixa da direita, cruzar o marco de 1150 m seleciona um ramal contínuo com destino alternativo em 1432 m, limite físico em 1450 m e separação lateral progressiva de 24 m. Permanecer nas faixas principais conserva o destino original. O modo guiado é obrigatório; o destino e a distância restante são recalculados pelo marco longitudinal, não pelo comprimento exato da curva, e a navegação textual acompanha a escolha. Não é roteamento em grafo de ruas reais nem seleção de múltiplos ramais; tráfego autônomo de saída ainda desaparece antes do ramal. Testes puros e Chromium adicionados. PROD 0.7 preservada.

## DEV 0.38 — rede rodoviária offline

Circuito estendido a 2,2 km com dois ramais dirigíveis (A e B) e três terminais. Grafo orientado de bifurcações, busca Dijkstra, distância restante dos ramais integrada numericamente ao longo da curva, escolha pelo botão Rotas e indicação GPS. Ao perder uma saída, recalcula o destino alcançável mais próximo; ao entrar em ramal diferente, seleciona o terminal daquele ramal. Ramais são unidirecionais e terminais, sem retorno/reconexão; não é uma rede real nem roteamento com congestionamento por aresta. Tráfego autônomo permanece na pista principal e no primeiro acesso experimental. Testes de grafo e seleção adicionados; PROD preservada.

## DEV 0.39 — retorno e desvio ponderado

O ramal B retorna à rodovia: curva de aproximação de 1950 a 2100 m, faixa auxiliar até 2160 m, reincorporação manual à esquerda no modo guiado. O grafo passa a oferecer dois caminhos ao terminal principal; Dijkstra pondera tempo pelo índice de velocidade dos veículos da pista principal e velocidade de referência no ramal. A navegação e distância restante seguem o percurso escolhido, sem teletransporte do jogador. A colisão guiada existente continua ativa. O ramal A ainda termina em seu terminal; a circulação autônoma no retorno, circuito fechado completo e rotas reais permanecem etapas futuras. Testes de escolha por congestionamento e retorno adicionados; PROD preservada.

## DEV 0.40 — circulação autônoma na rede

Ramal B recebe um veículo inicial dedicado e candidatos da pista principal (cota determinística e recomendação ponderada). Veículos entram pela faixa auxiliar, percorrem o ramal, verificam espaço na faixa de retorno, reservam as faixas durante a reincorporação e param no limite se não houver espaço. Indicadores de velocidade média, veículos e fila nos segmentos de aproximação, principal e B; custos atualizados a cada segundo simulado e velocidades no cockpit. O ramal A conserva o terminal sem retorno. Modelo didático offline, sem dados ao vivo ou garantia absoluta de ausência de colisões. Testes unitários e Chromium adicionados; PROD preservada.

## DEV 0.41 — dois desvios interconectados e GPS de tráfego

O ramal A possui curva de retorno de 1450 a 1540 m e usa a faixa auxiliar da saída B até 1600 m para reincorporação manual. O grafo conecta os terminais posteriores e permite desvios sucessivos A/B; os custos de aproximação, pista principal e cada ramal são separados. GPS mostra segmentos cinza (sem amostras), verde (livre), amarelo (lento) e vermelho (fila/velocidade baixa), com tooltip de velocidade e fila simulada. A rota é atualizada quando muda a recomendação de desvio. A circulação autônoma dedicada continua no B; não há circuito físico fechado bidirecional nem dados reais. Testes adicionais de geometria, grafo e classes de congestionamento. PROD preservada.

## DEV 0.42 — autonomia nos dois ramais e PMV

A lógica de reincorporação autônoma foi generalizada aos ramais A e B, mantendo reserva de faixa e distância de segurança. O controlador processa candidatos a retorno por posição longitudinal, mede filas nos últimos 65 m e evita encaminhar novos veículos a retornos com dois ou mais parados. Dois painéis de mensagem variável 3D antes das saídas exibem advertências de fila, disponibilidade de desvio ou orientação normal; usam os mesmos indicadores simulados do GPS. O cockpit exibe velocidade por ramal. A circulação é unidirecional, didática e offline; circuito fechado completo e calibração real permanecem futuros. Testes de regressão e Chromium adicionados. PROD preservada.

## DEV 0.43 — circuito fechado de mão dupla

Novo cenário didático independente da rede de ramais: duas retas de 450 m ligadas por duas semicircunferências de raio 65 m (aprox. 1,308 km por volta). Sentidos horário/anti-horário selecionáveis na garagem, continuidade geométrica e tangencial no fechamento, tráfego nos dois sentidos sem respawn na emenda, distância de segurança circular, contador de voltas e odometria sem salto. Três destinos selecionáveis no menu de alternativas, distância restante circular e sinalização no cockpit. O jogador conserva o sentido selecionado durante a operação; retornos com cruzamento de faixas, conexões deste oval à rede A/B e interseções em desnível não fazem parte desta etapa. Testes de geometria, continuidade, fila na emenda e Chromium adicionados. PROD preservada.

## DEV 0.44 — interseções coordenadas e travessia em desnível

Cenário didático independente de 1,2 km, com dois cruzamentos a 360 e 760 m e defasagem semafórica de 12 s, quatro sinais orientados por sentido, linhas de retenção, proteção da zona de conflito e circulação transversal. Travessia elevada a 560 m, altura de tabuleiro de 6,4 m e rampas de aproximação suaves; veículos transversais em nível distinto não bloqueiam a pista principal nem acionam falsamente o radar frontal. GPS mostra interseções, passagem inferior e instruções; mapa identifica a via elevada. O jogador percorre a pista principal; conversões e acessos dirigíveis entre níveis ficam para etapas posteriores, e estruturas e tráfego são esquemáticos. Testes unitários e Chromium adicionados. PROD preservada.

## DEV 0.45 — viaduto, túnel e acessos integrados

Novo corredor offline de 2,2 km que combina a rede A/B já dirigível e a infraestrutura esquemática. Viaduto longitudinal entre 490 e 790 m, tabuleiro a 6,4 m com aproximações suaves, pilares, parapetos e via inferior visual. Túnel entre 900 e 1040 m, abertura de 5,5 m, iluminação, portais e redução sinalizada a 60 km/h nos dois sentidos; faróis automáticos e ajuste da câmera durante passagem. GPS, altimetria simulada e mapa destacam a infraestrutura. Os ramais A/B continuam selecionáveis com saídas e reincorporação. Não há ainda trevo completo com ligação dirigível à via inferior; ela é cenográfica, e os elementos estruturais não foram dimensionados para uso real. Testes de perfil e integração Chromium adicionados. PROD preservada.

## DEV 0.46 — praça de pedágio didática

Corredor independente de 1,6 km com praça a 750 m e quatro faixas, duas por sentido: eletrônica interna, manual externa. Cobertura, cabines, sinalização, cancelas e luzes animadas, filas e atendimento de tráfego autônomo. O jogador escolhe a faixa antes dos últimos 30 m, para na manual e pressiona E ou aproxima-se lentamente na eletrônica (limite sinalizado 30 km/h). Cobrança virtual única por operação: moto R$ 4, carro R$ 8, veículos longos leves R$ 12, pesados R$ 24; registro na carteira e despesas de carreira/empresa. Tarifas fictícias, sem serviço de pagamento real ou integração com concessionárias. A praça não está conectada aos corredores anteriores; ultrapassagens autônomas ficam desativadas nesse cenário. Testes de atendimento, cancelas, cobrança e Chromium adicionados. PROD preservada.

## DEV 0.47 — obras e desvios temporários

Cenário independente de 2,2 km usando a rede A/B, com interdição da faixa direita entre 610 e 690 m (75 s) e da pista principal no sentido de ida entre 1300 e 1370 m (110 s). Ativação condicionada à aproximação e à ausência de veículos na zona de obra; cones, barreiras, sinalização e máquina cenográfica. Controlador bloqueia a faixa afetada, tenta incorporar tráfego à esquerda no trecho parcial e encaminha veículos ao ramal A no bloqueio total. GPS pondera espera remanescente e desvio; PMV indica interdição e painel/mapa informam a ocorrência. Reabertura temporizada. Não são obras reais; fechamento total é apenas de um sentido, retorno/oposição não é afetado. O desvio ainda exige manobra do jogador e os testes Chromium não percorrem integralmente cada obra. PROD preservada.

## DEV 0.48 — ocorrência rodoviária e atendimento emergencial

Cenário de 2,2 km sobre a rede A/B: ocorrência fictícia, veículo imobilizado e bloqueio temporário do sentido de ida entre 1330 e 1370 m. Ativação segura quando a zona está desocupada; polícia aos 15 s, ambulância aos 28 s, guincho aos 45 s, retirada a partir de 70 s e liberação aos 90 s. Equipes visuais percorrem lateral reservada esquemática, com luzes intermitentes; não são agentes físicos independentes e não representam atendimento médico real. GPS recalcula pelo ramal A, PMV e painel informam etapas e radar identifica obstáculos. Não há vítimas renderizadas, colisões físicas novas ou despacho real. Testes de estado e integração Chromium adicionados; percurso completo não testado no navegador. PROD preservada.

## DEV 0.49 — infraestrutura rodoviária integrada

Missão offline contínua de 2,2 km: praça manual/eletrônica a 100 m, incorporação 140–480 m, viaduto 490–790 m, túnel 900–1040 m, saídas e retornos A/B, ocorrência emergencial 1330–1370 m e obra parcial 1790–1850 m. Pedágio parametrizado, módulos de emergência/obras compostos, GPS, PMV, mapa, sinalização e carteira comuns. Corrige a seleção do perfil retilíneo em todos os cenários de ramais, evitando que estruturas e rede de acessos sejam montadas sobre um eixo curto e sinuoso. Interseções semaforizadas, rotatória, circuito fechado e balsa continuam como missões separadas, sem conexão física a este corredor. Não há malha nacional contínua, prevista na etapa 0.70+. Testes unitários cruzados e inicialização Chromium adicionados; percurso integral não verificado no navegador. PROD preservada.

## DEV 0.50 — motor de dinâmica inercial

Motor de dinâmica em unidades SI integrado à condução guiada e livre. Massa efetiva inclui inércia rotacional equivalente e carga fictícia por categoria; forças explícitas de tração, resistência ao rolamento, arrasto aerodinâmico quadrático (densidade de referência 1,225 kg/m³) e componente longitudinal do peso. Resposta progressiva do acelerador e direção com constantes de tempo por veículo, frenagem prioritária, orçamento de aderência combinado, suavização da velocidade lateral e guinada. Painel informa massa e resistência aerodinâmica. O avaliador anterior é mantido como referência de regressão. Parâmetros são aproximações didáticas, não calibração de veículos reais; condução guiada ainda segue o eixo e não simula derrapagem livre completa, suspensão detalhada e transmissão serão aprimoradas em versões subsequentes. Testes unitários e verificação Chromium adicionados. PROD preservada.

## DEV 0.51 — suspensão e transferência dinâmica de carga

Modelo de resposta de segunda ordem amortecida por roda, com perfil de curso, frequência, amortecimento e compressão estática por categoria. Distribuição das cargas longitudinais e laterais conserva a normal total. Carga útil provoca compressão adicional. Integração com subpassos de até 1/120 s, limites de curso e movimento visual de carroceria (heave, pitch, roll) e rodas no modo guiado. Duas zonas de irregularidade sintética no circuito de treinamento (230–310 e 520–600 m), sem alterar a malha de colisão. Modo livre Havok usa os coeficientes por roda nos contatos existentes; massa do corpo rígido permanece a original, e modo simplificado não resolve dinâmica vertical completa. Painel indica utilização máxima do curso; debug expõe cargas, compressão e força estimada por roda. Parâmetros e frequências efetivas didáticas, sem calibração experimental ou modelo multicorpos. Testes de conservação, amortecimento, carga, irregularidade e integração Chromium adicionados. PROD preservada.

## DEV 0.52 — transmissão veicular

Câmbio automático padrão e manual selecionável nas configurações (teclas +/− ou botões no painel). Relações fictícias por categoria, diferencial, RPM em função da velocidade e relação, seleção automática com histerese, bloqueio de redução acima da rotação máxima, intervalo de troca com interrupção de tração, neutro, ré após parada e freio-motor simplificado. Veículos elétricos usam relação fixa; indicador de marcha e RPM no painel/cockpit. Não há pedal de embreagem independente, curvas de torque ou transmissão física detalhada; a força disponível usa fator de relação simplificado, e o próximo marco 0.53 trata torque/potência/consumo. Testes unitários e integração Chromium adicionados. PROD preservada.

## DEV 0.53 — motor, potência e energia

Curvas de torque interpoladas por categoria, potência de eixo P=Tω, força de roda pela relação total, eficiência e raio; limite de tração já existente e redução por troca/desacoplamento. Tanques simulados de 50/75/300 L, baterias 75/6 kWh. Consumo em L/h ou kWh/h, balanço acumulado por trecho, média após 100 m e autonomia extrapolada; elétricos recuperam parte da potência de frenagem com limite de regeneração e capacidade. Energia permanece compatível com abastecimento percentual existente. Indicadores detalhados no diagnóstico, som acompanha RPM. Curvas, eficiências e capacidades são fictícias; freio regenerativo simplificado, sem mapas de eficiência, temperatura, tensão ou degradação. Potência/torque exibidos são disponíveis, não medidos. Média reinicia por operação/trecho. Testes adicionados. PROD preservada.

## DEV 0.54 — pneus e frenagem combinada

Modelo por roda com sensibilidade à carga normal, repartição da tração por eixo e da frenagem pela categoria, círculo de aderência local e prioridade longitudinal na frenagem. Asfalto seco/molhado, cascalho e terra selecionáveis nas configurações; parâmetros de atrito e rolamento fictícios. Saída da pista no modo livre usa terra. Escorregamento longitudinal e ângulo lateral são estimativas filtradas a partir da demanda/aderência, não integração da rotação livre da roda ou modelo Pacejka calibrado. Saturação individual e distância estimada no diagnóstico; malha visual da pista não muda com a opção. Controle ABS/ESC/TCS reservado ao marco seguinte. Testes unitários e de integração Chromium adicionados. PROD preservada.

## DEV 0.55 — ABS, TCS e ESC

Assistências individuais ativadas por padrão nas configurações. ABS modula demanda de frenagem por roda próxima ao limite, reservando parte da aderência lateral; TCS limita demanda de tração no eixo motriz pela capacidade combinada; ESC reduz demanda motriz e aplica frenagem seletiva traseira quando há excesso de demanda lateral ou erro de guinada em modo livre. Indicadores ON/OFF/ATIVO no painel; ESC indisponível para motocicleta. Integração com limites de força por roda e correção aproximada da guinada livre. Modelo didático de demanda/aderência estimadas, não possui sensores, rotação independente de rodas, hidráulica ABS pulsada ou controle homologado. Condução guiada segue eixo; ESC não substitui a frenagem assistida. Testes unitários e integração Chromium adicionados. PROD preservada.

## DEV 0.56 — caminhão articulado

Garagem: selecione Caminhão diesel e marque Semirreboque. Cenário local, física compatível; caminhão rígido permanece padrão. Cavalo mecânico de 5,8 m e semirreboque visual de 8 m com pivô independente, cinemática de roda sem escorregamento derivada do deslocamento da quinta roda; marcha à ré amplia a articulação, aviso acima de 45°, limite didático de 75° com interrupção do movimento. Indicadores de risco lateral e carga estática distribuída em cinco eixos, incluindo reação da quinta roda. O carregamento fictício de 3,5 t é aplicado na entrega após coleta. Não é um conjunto multicorpos Havok: colisões e tráfego continuam aproximados pelo veículo principal; sem colisão independente, suspensão própria, acoplamento/desacoplamento ou transferência dinâmica de massa do reboque ao trator. O modo livre compatível permite manobras; o guiado conserva as restrições da faixa. Testes do modelo e disponibilidade no navegador adicionados. PROD preservada.

## DEV 0.57 — dinâmica de motocicleta

Modelo específico de inclinação filtrada em direção ao equilíbrio atan(ay/g), limite por aderência e ângulo máximo didático, resposta de contraesterço estimada na transição, esterço direto e apoio do piloto em baixa velocidade. Distribuição adaptativa da demanda de frenagem dianteira/traseira pela transferência de carga; integração ABS/TCS por roda. Modelo visual do condutor com inclinação do tronco, pernas e guidão animados. Indicadores de inclinação, equilíbrio e risco; diagnóstico com repartição de frenagem. Moto utiliza física compatível para preservar equilíbrio; não simula quedas, giroscópios, rotação independente das rodas ou contraesterço real de um sistema multicorpos; no modo guiado segue o eixo da pista. Testes unitários e disponibilidade do modelo Chromium adicionados. PROD preservada.

## DEV 0.58 — desgaste, danos e manutenção

Desgaste individual de pneus, freios, motor, suspensão e carroceria; condição de veículos próprios persiste no armazenamento local, migrando o antigo desgaste global. Empréstimos têm condição temporária em memória. Taxas aceleradas e fictícias dependem de distância, clima, uso de freio, escorregamento estimado, carga, rotação e irregularidade. Colisões reconhecidas pelo jogo geram dano aproximado por velocidade. Condição afeta aderência, capacidade de frenagem, força motriz e amortecimento; carroceria tem indicador de dano sem deformação visual. Oficina na garagem (veículos próprios, fora de operação) ou pelo botão de oficina nas configurações junto ao posto de energia, parado, com cobrança fictícia e reparação integral. Não há detecção independente de impacto em semirreboque, modelo de fadiga, temperatura de freio, danos de malha ou oficina física nova; prevenção de colisões guiadas não causa dano. Testes unitários e Chromium adicionados. PROD preservada.

## DEV 0.59 — laboratório de dinâmica e verificação numérica

Painel de diagnóstico > Laboratório de dinâmica veicular: ensaios virtuais das cinco categorias, sem carga ou carregadas. Aceleração 0–60 km/h usando motor, transmissão e forças reais do modelo; frenagem 60–0 km/h sem reação em pista seca, molhada, declive de 6% e componentes desgastados; curva de 40 m; energia consumida e verificação de forças/curso de suspensão. Testes automáticos com passos 1/30 e 1/60 s, incluindo convergência, conservação de carga, limites de aderência e comparação da distância de parada. Correção da estimativa no painel: usa transferência de carga em frenagem reta hipotética e ABS/condição selecionados, independentemente do pedal, com reação de 0,9 s; resistência ao rolamento e ar não creditadas na estimativa. Amortecimento reportado incorpora desgaste. Parâmetros de categorias são didáticos e não ajustados a dados empíricos de fabricantes ou ensaios de campo; resultados constituem verificação numérica interna, não validação experimental nem calibração física certificada. PROD preservada.

## DEV 0.60 — cockpit digital panorâmico

Painel horizontal integrado com hierarquia visual: sensores ADAS na faixa superior permanente, velocidade/energia/marcha e assistências à esquerda, navegação e mapa OSM ao centro, informações de viagem/clima à direita. Diagnóstico de manutenção, aderência, suspensão, altimetria, multas e outros dados secundários disponíveis em Detalhes da missão; sem perda dos identificadores e atualizações existentes. Layout compacto específico para desktop, celular em retrato e paisagem, preservando área de estrada e comandos multitouch. O painel é HTML/CSS funcional, não uma imagem; mantém arte SVG e instrumentos do cockpit por veículo, cuja atualização individual segue na 0.61. Testes de limites geométricos dos instrumentos em Chromium adicionados. PROD preservada.

## DEV 0.61 — instrumentos específicos por veículo

Mantém os cinco interiores SVG e o painel panorâmico funcional, com paleta de destaque própria: hatch SPORT (rotação/aceleração), van ELECTRIC (autonomia estimada após distância mínima e regeneração), pickup UTILITY (aderência e inclinação da via), motocicleta RIDE (inclinação e estado de equilíbrio), caminhão FREIGHT (massa e articulação opcional). Instrumentos antes decorativos substituídos por dados de simulação; informação secundária de potência, energia, divisão de freios ou cargas por eixo nos detalhes. Indicadores auxiliares no painel panorâmico e no interior SVG, com alertas. Não há atualização dos modelos 3D da cabine nesta etapa; as leituras são estimativas do motor didático, não medições. Testes unitários e de montagem em Chromium. PROD preservada.

## DEV 0.62 — GPS 3D e voz

Próxima manobra e símbolo direcional integrados ao painel; chevrons ciano animados na pista local com pequena reserva de meshes reutilizáveis, seguem o percurso selecionado e seus retornos no grafo didático. No mapa geográfico 3D usa o traçado georreferenciado existente (sem chevrons locais). Orientação visual desativável. Voz opcional ativada explicitamente nas configurações, com SpeechSynthesis e preferência pt-BR, avisos por faixas de 300/120/40 m e intervalo mínimo de 4 s; disponibilidade depende das vozes instaladas pelo navegador/sistema. Detecta afastamento em modo livre e sentido contrário, sem inventar nova rota: recálculo permanece por seleção de alternativas existente. Sem comandos automáticos de direção ou tráfego real. Testes unitários da lógica de avisos e Chromium da orientação visual; áudio audível depende do dispositivo e não é verificado pelo teste automatizado. PROD preservada.

## DEV 0.63 — Head-Up Display

Projeção virtual HTML/CSS exclusiva da câmera interna (inclui motocicleta), transparente e não interativa, com velocidade real da simulação, limite didático/OSM, próxima manobra e distância. Prioridade para alertas de colisão frontal, desvio/sentido contrário, proximidade lateral/traseira, faixa e excesso de velocidade; mantém sensores originais. Controle independente de ativação e brilho nas configurações, contraste noturno, suspensão durante pausa e modais, adaptação portrait/landscape. Não constitui projeção ótica, HUD georreferenciado no mundo, nem novo detector ou sistema de frenagem. Testes de prioridade e limites visuais em Chromium. PROD preservada.

## DEV 0.64 — controle de cruzeiro adaptativo (ACC)

Botão ACC no painel ou tecla K captura a velocidade atual (a partir de 0,5 m/s), limita o alvo ao limite da via e ajusta a demanda de tração e frenagem pelo radar frontal simulado. Distância de referência de 4 m mais 1,5/2/2,5 s de intervalo temporal, selecionável nas configurações; desacelera atrás de alvo mais lento e retoma o alvo quando há espaço. Indicadores no painel e HUD. Acelerador, freio, ré, pausa, perda de foco/modal, perda de radar ou saída da pista cancelam a assistência. Restrito à condução guiada, transmissão automática/elétrica, sem motocicleta ou balsa. Usa amostragem do radar existente (~5 Hz), não representa ACC homologado nem garante distância mínima ou frenagem de emergência; controle de cruzamentos e obstáculos continua didático. Testes de demanda e integração Chromium adicionados. PROD preservada.

## DEV 0.65 — monitoramento de pontos cegos e aproximação lateral

O radar lateral agora distingue ocupação da região lateral/traseira e veículo em aproximação na faixa adjacente (até 65 m e TTC estimado de até 4 s). Setas ou comando lateral elevam o alerta do lado pretendido; indicador PC no painel, luz âmbar ou vermelha nos retrovisores SVG, mensagem prioritária no HUD e aviso estéreo quando o áudio estiver ativo e o navegador suportar StereoPanner. A visão dos retrovisores continua esquemática. Não bloqueia mudança de faixa nem constitui detecção real de pontos cegos; geometria/velocidades são simuladas, sem sensor físico. Testes de ocupação, aproximação, intenção e integração visual adicionados. PROD preservada.

## DEV 0.66 — frenagem autônoma de emergência (AEB)

Assistência longitudinal didática opcional, desativada por padrão nas configurações, independente do ACC. Estima aproximação frontal, tempo para colisão (TTC) e distância de intervenção com aderência, condição de pneus/freios e declividade; a demanda de frenagem é limitada pela dinâmica e pelo modelo de pneus já existente. Cancela ACC e prioriza freio sobre acelerador durante intervenção, com retenção próxima de alvo parado após frenagem. Radar com mais de 0,6 s de idade desabilita a intervenção; restrita à condução guiada de automóveis, vans, caminhonetes e caminhões, sem ré, motocicleta, balsa ou fora da pista. Indicadores de alerta, frenagem e estado no radar, HUD e detalhes da missão. Não é AEB homologado, não garante evitar impacto nem simula sensores físicos; testes unitários de limiares e integração de ativação/desativação Chromium adicionados, sem ensaio completo de colisão no navegador. PROD preservada.

## DEV 0.67 — assistência de permanência em faixa (LKA)

Assistência lateral didática opcional, desativada por padrão, em condução guiada a partir de 18 km/h. Estima a distância à marcação a partir da geometria simulada e da largura do veículo e aplica correção proporcional/amortecida, limitada a 42% do comando lateral. Direção manual e seta têm prioridade, sem manobra automática de troca de faixa. Utiliza a faixa positiva mais próxima, sem intervenção em ramais, pedágios, rotatórias, cruzamentos dedicados, balsas, motocicletas, marcha à ré ou fora da pista. Integração independente com ACC/AEB, com prioridade de alerta frontal no HUD. Não simula câmeras nem torque real no volante; não é direção autônoma. Testes unitários e de ativação/desativação no navegador adicionados. PROD preservada.

## DEV 0.68 — estacionamento assistido e visão 360°

Acione 360° no cabeçalho ou O durante a condução. Exibe vista superior esquemática local, quatro setores de proximidade (frente, traseira, esquerda, direita), guias traseiras indicativas do comando, alerta por distância e bipes progressivos quando o som estiver ativo. Visualização suspensa acima de 15 km/h, em pausa, diálogos, motocicleta, balsa e prévia geográfica. Permite continuar dirigindo, sem modal. Obstáculos provenientes dos atores simulados; não representa imagens ópticas de quatro câmeras nem todos os objetos decorativos. Não executa estacionamento automático nem garante ausência de contato. Testes de projeção, distâncias e abertura/fechamento da vista adicionados. PROD preservada.

## DEV 0.69 — coordenação ADAS

Arbitragem central de comandos longitudinais e laterais: AEB tem prioridade sobre ACC, bloqueia correção LKA durante frenagem de emergência, direção manual/seta têm prioridade sobre LKA, e ocupação/aproximação do lado da correção suspende LKA. Radar desatualizado (>0,6 s) suspende comandos automáticos; controles manuais permanecem disponíveis. Diagnóstico por fonte prioritária, contadores de episódios por missão (não são contagem de colisões evitadas) e redução de concorrência sonora de estacionamento e alertas laterais. Sem direção autônoma, sem validação de sistemas reais. Testes unitários de conflitos e integração de diagnóstico no navegador adicionados. PROD preservada.

## DEV 0.70 — expansão da malha rodoviária brasileira

Cinco novos corredores regionais pré-configurados (pontos de referência aproximados, não rotas oficiais): Belém–Ananindeua (PA), Recife–Olinda (PE), Brasília–Taguatinga (DF), Belo Horizonte–Contagem (MG) e Curitiba–São José dos Pinhais (PR). Catálogo compartilhado entre o jogo e o gerador de snapshots; total de oito presets geográficos, incluindo os três anteriores. Cada novo percurso possui missão e recompensa fictícias, limite didático e integra os modos entrega/exploração existentes. A geometria só é aceita após validação OSRM/Valhalla; o workflow tenta obter snapshots e o jogo usa cache validado ou consulta online, sem substituição por geometria inventada. Não significa que todas as rotas tenham sido baixadas ou verificadas em campo; não implica cobertura integral do país. Testes verificam catálogo, coordenadas, integração no seletor e rejeição de extremos invertidos. PROD preservada.

## DEV 0.71 — perfil topográfico estimado

Amostragem do DEM Copernicus por Open-Meteo em até 240 pontos (120 em modo econômico), lotes de até 80, com rejeição de picos isolados e suavização bidirecional com inclinação limitada a 12%. A interpolação alimenta a elevação da geometria local e a dinâmica longitudinal existente. Painel de perfil longitudinal com altitudes, desníveis acumulados, inclinação máxima estimada e resolução efetiva da amostragem; MapLibre mantém o terreno geográfico raster DEM independente. Se o serviço falhar, o perfil fica plano e o painel é ocultado com indicação explícita da indisponibilidade. Rio–Niterói conserva o tabuleiro didático, pois DEM de terreno não representa a estrutura. Não é levantamento topográfico nem modelo estrutural, e não recupera cotas reais de todos os viadutos e túneis. Testes unitários de interpolação, limites, simetria, outliers e entradas inválidas. PROD preservada.

## DEV 0.72 — infraestrutura georreferenciada

Inventário compartilhado entre cenário local e Atlas para pontes, viadutos, passarelas, túneis, ferrovias, pedágios e serviços mapeados; seleção da infraestrutura já carregada nas três zonas próximas, ficha OSM, comprimento aproximado da geometria quando disponível e indicação da estrutura mais próxima por distância à posição de referência. Refinamento da representação de pontes: alinhamento com o corredor evita tratar cruzamentos como tabuleiro da pista; largura estimada a partir dos atributos OSM e limites de segurança visual. Gestão de duplicatas, descarte de zonas e rejeição de consultas incompletas. Modelos esquemáticos, sem reconstrução estrutural exata, sem inspeção ou certificação de gabarito; dados ausentes não são inventados. PROD preservada.

## DEV 0.73 — centros urbanos, edifícios e bairros

Cenário local: volumetria baseada em altura, número de pavimentos e min_height cadastrados no OSM, com estimativas identificáveis quando ausentes; paleta diferenciada para habitação, comércio, indústria e edifícios institucionais. Proteção adicional contra cruzamento de fachadas com a pista, validação de polígonos fechados e consultas com quotas distintas para infraestrutura, referências urbanas e edifícios (50 em modo econômico, 100 em modo normal por zona). Identificação do ponto urbano mapeado mais próximo e diagnóstico de tipologias e procedência das alturas. Não identifica limites administrativos dos bairros, não reproduz fachadas reais e não substitui fotogrametria. MapLibre mantém sua volumetria geográfica existente. PROD preservada.

## DEV 0.74 — vegetação regional e biomas

Seis perfis artísticos selecionáveis antes da missão: Amazônia, Cerrado, Caatinga, Mata Atlântica, Pantanal e Pampa. Diferenciação de altura, densidade, forma de copa, paleta e solo no cenário local. Presets regionais dos corredores conhecidos; rotas personalizadas e didáticas usam perfil genérico não classificado. Modo econômico reduz densidade e complexidade geométrica. Árvores OSM no mapa 3D conservam posições e alturas estimadas e recebem o perfil artístico. Não constitui classificação geoespacial oficial de biomas, inventário de espécies ou cobertura vegetal real; seleção manual permite explorar outros estilos. Testes unitários de determinismo e LOD. PROD preservada.

## DEV 0.75 — meteorologia dinâmica

Tempo local Open-Meteo com fuso automático ou cenários didáticos selecionáveis (seco, chuva, tempestade, neblina). Modelo contínuo de umedecimento/secagem da pista, intensidade de chuva, nebulosidade e visibilidade aproximada; a aderência automática e AEB usam a umidade existente. Atualização por deslocamento de mais de 3 km ou falha, verificada a cada 180 s de simulação; dados anteriores são mantidos e rotulados se indisponíveis. Proteção contra respostas de consultas antigas. Efeitos visuais no mapa e cenário local. A visibilidade e a umidade são aproximações didáticas, vento informado sem modelo aerodinâmico dedicado, não previsão de condições reais de segurança rodoviária. PROD preservada.

## DEV 0.76 — ciclo solar e iluminação

Posição solar aproximada com latitude/longitude, data e UTC; iluminação contínua, sombras direcionais, matizes de crepúsculo e faróis automáticos considerando altitude solar, chuva/neblina e túneis didáticos. Hora real, ciclo acelerado e quatro horários solares selecionáveis. Postes com emissividade dinâmica apenas em circuitos fictícios; não representam iluminação pública cadastrada. MapLibre recebe intensidade e posição luminosa aproximadas, preservando tema noturno. Testes astronômicos aproximados e faróis. PROD preservada.

## DEV 0.77 — hidrografia e travessias

Consulta OSM regional de até 20 registros de corpos hídricos por zona, polígonos simples fechados triangulados, representação linear de rios/canais/córregos com largura cadastrada ou estimada, registro de litoral sem inventar polígonos oceânicos. Superfícies locais esquemáticas abaixo da pista, sem alterar colisão ou topografia. Ondulações animadas no canal didático da balsa, material de água dependente de vento, nebulosidade e iluminação, coloração de água cartográfica e contagem de tempo restante de travessia. Polígonos complexos/relações multipolígonos e batimetria não contemplados; travessia continua fictícia, não roteamento marítimo real. PROD preservada.

## DEV 0.78 — terminais de transporte

Atlas e inventário do corredor ampliados para aeródromos, pistas, terminais/hangares, estações e terminais ferroviários de carga, portos e balsas. Metadados IATA/ICAO quando cadastrados, categorias modais, fonte e distância à referência geográfica. Consultas limitadas por zona, renderização local de pistas mapeadas quando afastadas da via e pequenos marcadores esquemáticos nos pontos/centros de terminais; não inventa plantas, equipamentos nem acessos. Geometrias cartográficas permanecem no MapLibre. Acessibilidade rodoviária, operação e horários reais não confirmados. Base de inventário para futura logística multimodal, não sistema de transporte aéreo/ferroviário operacional. PROD preservada.

## DEV 0.79 — continuidade interestadual

Viagens rodoviárias até 1.500 km em etapas de aproximadamente 45 km, agora com instruções de navegação OSRM associadas a cada trecho por posição, estimativa de duração e combustível (referência fictícia 10 km/L e R$ 6/L), distância concluída por etapas. Checkpoint local no início e conclusão de cada etapa, validação de geometria, sequência, energia e veículo na restauração. Retomada explícita pela garagem; trecho incompleto reinicia na origem com energia/proteção do checkpoint, não na posição exata. Apenas um checkpoint por dispositivo, sem sincronização remota e sujeito ao armazenamento do navegador. Não há roteamento marítimo nem confirmação de tarifas/tempos reais. PROD preservada.

## DEV 0.80 — sistema econômico integrado

Livro-caixa local em centavos inteiros com saldo de abertura migrado da carteira existente, receitas/despesas acumuladas e últimos 150 lançamentos categorizados. Entregas, bônus, multas, pedágios, combustível, serviços, veículos, manutenção, contratação, despacho e conclusão de operações autônomas usam o mesmo motor de movimentação. Extrato na garagem/configurações com filtro, saldo e conciliação. Mantém regras anteriores de saldo negativo nas despesas compulsórias e verificações de saldo nas compras. Dados históricos anteriores não são reconstruídos; sem banco remoto nem transações reais. Testes de persistência, lançamento e bônus. PROD preservada.

## DEV 0.81 — mercado de veículos

Compra de cinco categorias, novos e usados (exceto veículo inicial), revenda com depreciação por quilometragem e desgaste, financiamento didático de novos: entrada de 30%, acréscimo de 12% sobre principal, seis pagamentos manuais sem vencimentos/juros de mora. Veículos vinculados à empresa, em operação autônoma ou com dívida não podem ser vendidos. Lançamentos de venda e parcelas integrados ao extrato. Um exemplar de cada categoria, catálogo e valores fictícios, sem negociação real. PROD preservada.

## DEV 0.83 — contratos dinâmicos

Seis ofertas diárias determinísticas nos corredores regionais e circuito de treinamento, renovadas à meia-noite UTC. Bônus variável, requisitos de veículo próprio vinculado, prazo em tempo de condução simulado (pausa não conta) e redução de 50% do bônus por atraso. Recompensa-base mantida, pagamento único por oferta, histórico e integração econômica. Contratos fixos preservados. Ofertas fictícias, sem demanda real nem retomada de contrato ativo após recarregar. PROD preservada.

## DEV 0.84 — transporte de passageiros e cargas

Manifesto opcional nas operações comuns, com passageiros ou carga em kg, validação de capacidade didática por categoria, embarque/coleta e desembarque/entrega nos pontos existentes, remuneração conforme ocupação, massa aplicada ao modelo longitudinal e diagnóstico. Entrega convencional e contratos empresariais preservados. Passageiros modelados como 75 kg por pessoa, capacidade estimada; sem animação de passageiros, transporte coletivo dirigível ou múltiplas paradas, sem homologação real. PROD preservada.

## DEV 0.85 — gestão empresarial e frota

Painel gerencial com estado por veículo vinculado, motorista e tempo restante das operações autônomas, utilização instantânea, disponibilidade, conservação média, quilometragem acumulada, estimativas de revisão/revenda, saldo devedor e resultado acumulado. Indicadores recentes de contratos manuais e despachos autônomos, atualização em tempo real no diálogo e diagnóstico. Não representa utilização histórica, quilometragem exclusivamente empresarial nem contabilidade fiscal; mantém limite de um veículo por categoria e persistência local. PROD preservada.

## DEV 0.86 — centros de distribuição

Inventário OSM de armazéns e áreas logísticas, volumes esquemáticos e referência de proximidade. Estoque virtual por corredor (origem e destino, 10 t por unidade), recebimento/expedição gerencial, transferência rodoviária via manifesto de carga e veículo próprio vinculado. Estoque transferido somente na entrega; taxa fictícia R$ 0,04/kg arredondada, livro-caixa e despesas empresariais integrados. Não simula inventário ou acesso reais; sem sincronização remota nem reserva persistente de missão ativa. PROD preservada.

## DEV 0.87 — logística multimodal

Despacho terceirizado de carga entre armazéns virtuais, planos rodovia–ferrovia–rodovia e rodovia–navegação–rodovia, cinco etapas com transbordos e acompanhamento temporal, custos por etapa, débito antecipado e movimentação de estoque sem duplicidade. Operação persistente com conclusão na reabertura do jogo. Uma transferência ativa por vez; bloqueio de outras movimentações de estoque enquanto ativa. Não representa itinerários, horários ou tarifas reais, nem condução direta dos modais dentro da cadeia. PROD preservada.

## DEV 0.88 — formação profissional

Quatro módulos especializados: condução defensiva, motocicleta, passageiros e cargas. Desbloqueio por XP, provas teóricas, prática em circuito compatível com mínimo de 100 m, sem infrações e proteção nas duas interações. Certificados persistentes e opcionais; exame geral e exploração livre preservados. Não equivale a CNH, habilitação legal ou treinamento profissional acreditado. PROD preservada.

## DEV 0.89 — economia regional dinâmica

Oito corredores com índices fictícios diários (ciclo UTC) de demanda, energia e logística. Demanda modifica recompensa-base e bônus de ofertas diárias; energia modifica tarifa do posto virtual. Índices da operação fixados ao iniciar a missão. Painel regional no extrato e prévia de remuneração na garagem. Circuitos didáticos e rotas não classificadas preservam índice neutro; indicador logístico ainda informativo, sem alteração nas tarifas de armazenagem/multimodal. Não usa preços, demanda ou indicadores econômicos reais. PROD preservada.


## DEV 0.90 — direção artística (primeira etapa, em validação)

Texturas procedurais determinísticas com granulação de asfalto em múltiplas escalas, variações do concreto e seis paletas artísticas de solo/vegetação aplicadas às margens do cenário local. Acabamento do painel digital e ação principal da garagem refinados sem alterar dimensões, comandos, indicadores de segurança ou física. Mantém resolução das texturas e quantidade de objetos existentes. Não é reprodução fotográfica, não representa a cor medida de cada bioma e não inclui novos modelos de veículos. Testes de diferenciação cromática adicionados; validação no navegador ainda pendente. Desenvolvimento isolado até a confirmação da DEV 0.89; PROD preservada.

Complemento de direção artística: interpolação contínua e limitada de cores do céu e luz solar conforme altitude solar, luminosidade e nebulosidade, com paleta quente de crepúsculo e dessaturação sob céu encoberto. A cor da neblina acompanha o céu; densidade da neblina, aderência, controles e intensidades luminosas anteriores permanecem preservados para entradas válidas. Sem novos objetos ou efeitos de pós-processamento. Testes de limites e entradas inválidas adicionados; avaliação visual em Chromium pendente.


## DEV 0.91 — modelos tridimensionais (primeira etapa, isolada)

Refinamento da malha procedural compartilhada: seção transversal da carroceria com 48 vértices por anel (antes 32), cinco intervalos de interpolação longitudinal (antes três), pneus com 72 divisões angulares (antes 36), 19 linhas de perfil (antes dez), três canais longitudinais e variação radial rasa da banda de rodagem. Modo leve preserva malhas anteriores para tráfego e dispositivos econômicos. Dimensões externas e colisores não alterados; sulcos exclusivamente visuais, sem modificação de aderência ou desgaste. Não são modelos CAD de fabricantes nem digitalizações. Testes de topologia, dimensões e LOD adicionados, inspeção de imagens e desempenho em navegador pendentes. Sem publicação ou promoção PROD.

Complemento DEV 0.91: aros vazados com geometria anular compartilhada e cinco a oito raios, dimensionados conforme categoria, integrados ao renderizador local e geográfico. O modo leve mantém os discos e três raios anteriores. Alteração exclusivamente visual, sem alterar colisores, dinâmica ou diâmetro dos pneus. Testes geométricos acrescentados; renderização, FPS e publicação ainda não confirmados.


## DEV 0.92 — materiais e iluminação (primeira etapa, isolada)

Cinco acabamentos PBR por categoria de veículo (metalização, rugosidade, verniz e rugosidade do verniz), compartilhados pelos renderizadores Babylon.js e Three.js. Asfalto local escurece e suaviza a microtextura de modo contínuo com umidade; conserva a lei anterior de rugosidade. Nenhuma mudança de aderência, massa, colisores ou parâmetros meteorológicos. Sem texturas adicionais, reflexos em tempo real ou novas chamadas de rede. Parâmetros artísticos, não propriedades medidas. Testes unitários adicionados, avaliação gráfica e publicação pendentes. PROD preservada.

Complemento DEV 0.92: a faixa rodoviária geográfica usa três estados visuais de umidade (seco, intermediário e molhado), com escurecimento coerente com o cenário local. Texturas adicionais são geradas somente quando necessárias, no máximo seis variações extras de 256×256 por mapa. Com detalhes desligados, a cor sólida acompanha a umidade. A nebulosidade isoladamente não escurece o pavimento por este mecanismo. Não representa reflexos especulares geográficos nem altera aderência, geometria ou dados OSM. Testes de textura adicionados; validação do navegador pendente.


## DEV 0.93 — animações (primeira etapa, isolada)

Fase angular das rodas acumulada com deslocamento assinado por tempo de simulação, compartilhada com o renderizador geográfico, evitando saltos de fase por mudanças na coordenada da rota. O mapa usa ângulo real de direção e sinal efetivo de frenagem, inclusive assistida; setas geográficas seguem o relógio de simulação e a direção selecionada. Quatro pequenas lentes por veículo geográfico, sem texturas externas. Controle, aderência e colisores preservados. Testes unitários adicionados; sincronização visual, FPS e validação no navegador ainda pendentes. PROD preservada.

Complemento DEV 0.93: transferência do movimento vertical, inclinação longitudinal e lateral da carroceria e curso visual individual das rodas ao renderizador geográfico; pivô da carroceria na altura do chassi, separado das rodas. Inclui a orientação transitória do tráfego durante mudanças de faixa. Limites visuais evitam valores inválidos; nenhuma intervenção na solução física. Testes unitários acrescentados, validação em navegador pendente.


## DEV 0.94 — áudio espacial procedural

Motor dependente de rotação ou velocidade (elétrico), ruído de pneus, vento e chuva com atenuação no cockpit. Até três veículos próximos com ganho por distância e panorama estéreo relativo à orientação do jogador, alcance simulado de 100 m, fallback mono. Web Audio iniciado por interação; silenciamento em pausa, diálogos, página oculta, parada e exploração de mapa. Alertas existentes preservados. Sons sintéticos, não gravações, sem HRTF, sem alteração física. Testes unitários de mixagem, panorama e silenciamento; avaliação auditiva e publicação pendentes.


## Revisão corretiva DEV 0.94 — lote 1: audibilidade e volume

Volume ajustável 0–100% nas configurações, persistido localmente, ganho do motor aumentado de 0,035 para 0,09 e atenuação no cockpit reduzida de 45% para 20%. Ruídos de pneus, vento, chuva e alertas reforçados dentro de limites de ganho; volume zero silencia também os novos alertas. Som permanece opt-in. Valores artísticos, não calibração em dB SPL. Teste auditivo em dispositivo real ainda necessário. Os demais recursos (túnel geográfico, armazéns, água, iluminação e continuidade) exigem lotes corretivos próprios; não confundir implantação de módulos com integração visual completa.

### DEV 0.94 — revisão corretiva: túnel local

Rotas OSM no simulador 3D local recebem revestimento, teto, passeios e luminárias ao longo de trechos de túnel rodoviário comprovadamente alinhados ao eixo simulado (até 1.500 m por intervalo, seção estimada a partir de tags). Exclui vias ferroviárias, passagens de edifício, bueiros e vias paralelas não alinhadas. Luz interna dedicada reutilizada por cena, redução da incidência solar no interior e faróis automáticos/limite visual da câmera também em túneis mapeados. Não é levantamento estrutural, não altera topografia ou colisores. Túnel geográfico MapLibre/Three, cobertura de túneis longos e validação visual continuam pendentes; depende dos dados OSM carregados. Testes de alinhamento e segmentação acrescentados.

### DEV 0.94 — revisão corretiva: túnel geográfico

O mesmo intervalo de túnel OSM alinhado à rota gera seções de revestimento, teto, passeios, portais e luminárias em Three/MapLibre; janela de 180 m atrás/220 m à frente, máximo de 60 seções, descarte das malhas e materiais fora do alcance. Ajuste da altura visual da câmera e iluminação interna em cockpit/externa. A altura segue o DEM do renderizador; não há escavação do terreno, perfil subterrâneo verificado ou representação real da seção. Vista panorâmica conserva luz externa. Teste Chromium com túnel OSM sintético na rota controlada, validação visual e publicação pendentes. Sem alterações de física, roteamento ou PROD.

### DEV 0.94 — revisão corretiva: viadutos alinhados à rota

Tabuleiro, longarinas esquemáticas e guarda-corpos compartilham parâmetros geométricos entre Babylon e Three/MapLibre. Seleção limitada a pontes rodoviárias OSM alinhadas ao eixo, com exclusão de ferrovia e passarelas; largura estimada, preservando a faixa de circulação. Janela geográfica limitada com descarte de malhas. O perfil altimétrico e os acessos existentes são preservados; não são gerados pilares com alturas ou fundações inventadas no corredor real, e estruturas sob o DEM podem ficar ocultas. Pilares do cenário didático permanecem. Ainda falta padronizar viadutos transversais, pilares e navegação de acessos reais. Testes unitários e Chromium acrescentados, sem validação visual real nesta etapa.

### DEV 0.94 — revisão corretiva: viadutos transversais e pilares

Vias rodoviárias OSM marcadas como pontes que cruzam transversalmente o eixo simulado recebem tabuleiro, longarinas, guarda-corpos e pilares compartilhados pelos renderizadores local e geográfico. Elevação visual esquemática de 6,2 m em relação à superfície de referência, sem representar levantamento de gabarito ou fundações; apoios apenas onde o centro está a pelo menos 9 m do eixo simulado. Não cria rampas, conexões navegáveis ou colisores. Limites de extensão e número de seções, remoção por zona, exclusão de vias paralelas. Testes de continuidade, classificação e posição de apoios, integração Chromium com OSM controlado. Validação visual real pendente.

### DEV 0.94 — revisão corretiva: armazéns e docas

Modelo visual compartilhado de fachadas logísticas, portas de carga, marquises e frisos. Registros com contorno OSM de edifício preservam o volume extrudado local e recebem detalhes sobre uma fachada estimada; no mapa geográfico estes detalhes complementam a extrusão cartográfica quando disponível. Registros pontuais recebem volume esquemático, pátio imediato e balizadores, apenas fora da pista. Duplicatas priorizam geometria. Limite de 18 modelos no mapa e descarte fora do alcance, redução de detalhes em modo econômico. Posições, dimensões de docas e pátios não são levantamentos reais; não cria acesso dirigível nem operação de carga. Terminais ferroviários e portuários ainda necessitam revisão específica. Testes unitários e Chromium incluídos; avaliação visual pendente.

### DEV 0.94 — revisão corretiva: terminais portuários e ferroviários

Representação cenográfica compacta compartilhada entre Babylon e Three/MapLibre: pórtico e contêineres no porto; trilho, vagão estático e contêineres no terminal ferroviário de carga; plataforma, abrigo e referência de embarque em estações/balsas. Posição vinculada ao registro OSM; dimensões, equipamentos, orientação e operação não são levantamentos reais. Instalação apenas se o volume de referência estiver afastado do eixo viário; marcadores existentes permanecem quando não houver espaço. Máximo de dez modelos geográficos próximos e descarte fora do alcance. Não cria cais reais, conexões navegáveis, trens ou guindastes animados. Testes unitários e Chromium com OSM controlado; inspeção visual real pendente.

### DEV 0.94 — revisão corretiva: hidrografia animada

Destaques de onda animados e compartilhados em polígonos e linhas de água OSM, com limites por feição e janela geográfica (32/64 modelos), verificações de margem e afastamento da rodovia. Sem preencher contornos abertos de costa. Fase, amplitude e brilho variam com vento, tempo e luminosidade; superfície local do Rio recebe material de água dinâmico. No mapa geográfico, os destaques são decorativos sobre o relevo e a cartografia de água existente. Não há reflexão especular de cena por render-to-texture, simulação hidráulica, batimetria ou marés; as alturas e larguras continuam aproximadas. Testes unitários e Chromium com OSM controlado incluídos. Inspeção visual real pendente.

### DEV 0.94 — revisão corretiva: iluminação urbana

Postes OSM explícitos (highway=street_lamp) próximos e fora do eixo rodoviário, com braço/luminária estimados e geometria compartilhada; postes didáticos usam o mesmo modelo. Ativação suave conforme luminosidade e nebulosidade, até duas luzes pontuais próximas (uma no modo econômico), emissividade e halo radial decorativo no mapa geográfico. Sem inventar postes quando OSM não contém registros. O halo não é iluminação física do pavimento vetorial; sombras adicionais de postes e faróis geográficos não são implementadas neste lote. Testes unitários e Chromium dia/noite incluídos; verificação visual e desempenho em hardware real pendentes.

### DEV 0.94 — revisão corretiva: faróis e sombras geográficas

Farol principal projetado sobre o mapa em cockpit e câmera externa, com máscara luminosa suave orientada pelo veículo, alcance limitado por visibilidade e qualidade, brilho dependente de umidade e foco SpotLight para objetos Three próximos. A configuração auto/on/off existente é respeitada. Sombras aproximadas de veículos próximos, deslocadas pela direção solar e atenuadas por nuvens; texturas compartilhadas e limite de 5/12 veículos. Não são sombras de oclusão física sobre cartografia vetorial nem reflexos reais; a superfície da projeção usa a altura DEM no centro. Inspeção visual em inclinações, cruzamentos e dispositivos reais pendente. Testes unitários e Chromium de acionamento e presença das sombras incluídos.

### DEV 0.94 — revisão corretiva: continuidade visual das vias secundárias

Seleção limitada de vias OSM no nível do solo: aproximação à rota principal e propagação de conexões por nós compartilhados (ou coincidência de vértices quando identificadores faltam). Exclusão de vias privadas e proibidas a veículos, pontes, túneis e outras camadas. Segmentos visualizados localmente e sobrepostos à cartografia geográfica, com descarte por zonas. O grafo visual não autoriza conversões, não cria pista física navegável fora do corredor OSRM e não substitui o cálculo de rotas. Testes unitários e Chromium com OSM controlado incluídos; validação visual em trajetos reais pendente.

### DEV 0.94 — revisão corretiva 12: GPS e alternativas de percurso

Rotas OSRM válidas ordenadas pela chegada estimada (tempo base, fator de pico e penalidade de ocorrências/filas simuladas próximas à geometria candidata). Exposição estimada por distância ao segmento, não por restrições de conversão; sem trânsito ao vivo. Sugestão contextual no botão Rotas quando houver fila/ocorrência na exploração. Seleção exige veículo parado, origem roteada a até 25 m e confirmação explícita, preservando os dados acumulados de viagem, energia e proteção; a geometria é carregada como novo trecho validado, com reinicialização do cenário. Não há recálculo automático em movimento ou navegação irrestrita nas vias secundárias. Testes de exposição e comparação, e teste Chromium da aplicação do desvio com métricas preservadas. Inspeção visual real pendente.

### DEV 0.94 — revisão corretiva 13: vegetação regional

Silhuetas distintas de copa alta, larga, aberta, palmeira e conífera; ramificação e parâmetros de forma compartilhados entre renderizadores. Registros de árvore OSM usam tipo de folha ou indicação de palmeira quando disponível; demais formas são artísticas, não identificação botânica. Removida a geração indiscriminada de árvores/armazéns fictícios ao longo de rotas reais locais. Árvores OSM próximas agora são instanciadas no simulador local, com altura de base aproximada pelo perfil da rota. Movimento de copa leve em função do vento, limitado por distância e qualidade. Texturas de solo já existentes preservadas; não se trata de fotogrametria, vegetação de cobertura contínua ou reconstrução de espécies reais. Testes de silhueta e geometria mapeada incluídos; inspeção visual e desempenho em hardware real pendentes.

### DEV 0.94 — revisão corretiva 14: cockpit e mobile

Atualização do cockpit e serviços em todos os circuitos, sem depender do módulo de vida. Cache de referências SVG, atualização de texto/atributos apenas quando mudam e redução de reconstruções redundantes dos espelhos. Controles multitoque aceitam deslizar dentro do grupo de direção ou pedais mantendo os outros ponteiros; liberação em cancelamento, perda de foco e mudança de orientação. Ajustes de layout para telas estreitas e paisagem baixa, preservando alvos de toque principais de 44 px. Teste Chromium no circuito de quatro faixas, mudança de direção com dois dedos e tela compacta. Sem alegação de aumento medido de FPS: validação de fluidez e ergonomia em hardware real pendente.

### DEV 0.94 — revisão corretiva 15: inspeção integrada e disponibilidade visual

A execução 46739767514 aprovou os testes automatizados da revisão 14, incluindo condução, infraestrutura OSM controlada, navegação, vegetação, iluminação, mobile e lançamento da PROD 0.7; 23 capturas foram geradas. A inspeção das capturas mostrou cenografia ainda simplificada, cartografia de teste sem contexto urbano real, e o painel ocupando parte importante do cockpit na horizontal. Não é validação de fidelidade gráfica real. A qualidade automática leve ocultava edifícios e detalhes gráficos, inclusive depósitos, terminais e árvores no modo geográfico; agora preserva esses controles e desativa apenas o relevo por padrão na inicialização econômica. A mudança de qualidade não sobrescreve preferências manuais; os limites de modelos e LOD econômico continuam. Incluído roteiro DEV no seletor de missões e capturas adicionais de noite, panorama e início do cenário integrado. Critérios manuais: conduzir em Rede rodoviária integrada, SP-160, Santos, Rio–Niterói e corredores regionais; confirmar feições visíveis, continuidade, iluminação, áudio e ergonomia conforme os registros carregados. O teste de presença de modelos não comprova visibilidade, ausência de oclusão ou fidelidade geométrica; FPS em hardware físico e inspeção real permanecem pendentes. Não iniciar DEV 0.95 ou promover PROD sem aprovação expressa após inspeção.


### DEV 0.94 — revisão corretiva 16: campo de visão mobile em paisagem

Em dispositivos de toque com largura de pelo menos 800 CSS px e altura de até 460 CSS px, o cockpit reserva uma única faixa inferior para o painel digital central e os comandos laterais. Direção e ações ficam à esquerda, aceleração, freio e ré à direita; os sete botões têm alvos de pelo menos 44 CSS px. O espaço vertical antes reservado à segunda faixa (52–54 px) deixa de ser necessário. O radar permanece na faixa superior do painel; retrato e paisagem estreita preservam o arranjo anterior. Teste Chromium adicional verifica posição, ausência de sobreposição dos controles, hit testing, limites da tela e espaço mínimo de visão em 844 × 390. Correção registrada em develop sem mudar o workflow fixado na revisão 15. Testes da revisão 16 e ergonomia em aparelho real ainda pendentes; não constitui aprovação visual ou autorização para DEV 0.95.


### DEV 0.94 — revisão corretiva 17: coerência geométrica ao alternar qualidade

O cache de malhas do renderizador geográfico agora inclui a assinatura das dimensões e detalhes de cada seção de túnel e ponte. Quando uma seção conserva o identificador mas muda comprimento, largura, gabarito, iluminação, portal ou apoio, sua malha anterior é descartada e reconstruída. Isso evita reutilizar geometria incompatível quando a discretização muda de 8 para 12 m ou vice-versa. O smoke test alterna qualidade leve e completa em um cenário OSM controlado, verificando que túneis, pontes, depósitos e terminais continuam presentes com edifícios e detalhes ativos. Este teste de presença não verifica diretamente fidelidade gráfica ou ausência de oclusões. Revisão 17 registrada em develop, sem alterar o pin da publicação 16 em andamento. Validação de navegador e cenografia real pendentes.


### DEV 0.94 — revisão corretiva 18: leitura visual da logística

O catálogo de peças compartilhado pelos renderizadores Babylon e Three foi enriquecido: depósitos com molduras de docas, travessas, janelas altas quando há altura disponível, marcações de pátio, batentes e claraboias no modo completo; terminais com faixas de pátio, postes e juntas de portas de contêiner, cabos do guindaste, cabine, apoios, truques e conjuntos de rodas de vagões. Geometria ilustrativa, não levantamento do equipamento existente; não altera localização OSM, nem autoriza condução dentro de pátios. Marcas e claraboias de pátio limitadas aos volumes esquemáticos com corpo próprio; fachada de edifício mapeado não ganha pátio fictício. Testes adicionados para dimensões, limites, detalhes em qualidade leve/completa e orçamento de peças; execução CI ainda pendente. A publicação anterior continua fixada na revisão 16.


### DEV 0.94 — revisão corretiva 19: tempo visual e iluminação de portais

Corrigido o relógio de animação para contabilizar cada subpasso físico, mantendo atualização visual apenas no último subpasso. Brilhos da água combinam duas oscilações limitadas, reduzindo intensidade sob nuvens e à noite sem alterar a superfície ou estender as marcas além dos limites anteriores. Entrada e saída de túneis usam transição smoothstep simétrica em até 12 m, compartilhada pelos dois motores, modulando iluminação interior e exterior. Faróis e gabaritos permanecem independentes da transição. Testes unitários adicionados para transições e limites de brilho. Não equivale a reflexos físicos ou validação visual real. Revisão 19 registrada em develop; publicação anterior fixada na revisão 16 até conclusão dos testes.


### DEV 0.94 — revisão corretiva 20: continuidade do contexto viário

Arestas OSM longas são subdivididas em intervalos de até 80 m antes do recorte local, evitando descartar uma via inteira apenas pelo comprimento. A seleção geográfica prioriza segmentos mais próximos do jogador, com identificadores estáveis baseados nos extremos e invalidação do cache por largura e classe. Quando a consulta possui vias principais alinhadas, a expansão exige conectividade topológica em vez de aceitar aproximação espacial isolada; a semente geométrica permanece como fallback ilustrativo quando nenhuma via alinhada é retornada. Uma via previamente catalogada sem malha pode ser renderizada se vier a integrar a rede conectada em outra consulta. Consultas incompletas não são aceitas e falhas não bloqueiam novas tentativas na mesma posição. Limites de peças e janela continuam ativos. O contexto é visual, não grafo roteável: sugestões de desvio permanecem dependentes do roteador externo e não são deduzidas dessas malhas. Testes unitários acrescentados ao rules.test.cjs, ainda não executados em CI. Publicação anterior fixada na revisão 19.


### DEV 0.94 — revisão corretiva 21: validação integrada e diagnóstico de áudio

Adicionado analisador PCM no grafo de áudio exclusivamente em DEV; o diagnóstico expõe estado de AudioContext, solicitação de som, volume, habilitação e RMS do sinal mestre. Smoke test Chromium verifica sinal não nulo com som ativo, silêncio durante pausa e menu, retomada e volume zero, restaurando o estado anterior antes dos testes seguintes. Não mede SPL, alto-falantes, áudio de alertas independentes ou percepção em hardware. Mantidos testes de radar, multitoque, cockpit, infraestrutura OSM controlada, água, iluminação, conexões, missões integradas e PROD 0.7. Critérios de aceite manual: (1) Rede rodoviária integrada, observar túnel, ponte, acessos e iluminação; (2) SP-160, portais e continuidade; (3) Santos, depósitos e terminais; (4) Rio–Niterói, água e luz; (5) corredores regionais, vias conectadas e desvios externos; (6) dispositivo móvel, ergonomia e som em volume real. Registrar rota, câmera, posição, qualidade, dispositivo e imagem de cada anomalia. A sequência de implementação 15–21 está registrada, mas as revisões 20–21 aguardam CI e publicação; a 19 segue em validação. Não iniciar DEV 0.95 nem promover PROD sem aceite visual expresso.


### DEV 0.94 — revisão corretiva 22: inspeção visual e paleta solar geográfica

Inspeção das capturas reais do workflow 46754541988 (26 PNGs): cockpit mobile horizontal confirma comandos laterais; captura rotabr-geo-night.png mostra fundo diurno claro embora modelos e postes usem iluminação noturna. O estilo de teste usa cartografia mock, portanto não comprova fidelidade urbana real. Corrigida a paleta cartográfica de fundo, vegetação, edifícios e vias para interpolar cores diurnas e noturnas pelo estado solar, independentemente da escolha natural/urbana; tema noturno manual continua fixo. Texturas de asfalto/fachadas passam a usar variante noturna abaixo de 25% de luz. Não são sombras físicas. Teste do navegador agora exige a cor efetivamente aplicada à camada de fundo em noite e dia, além dos postes. Pendentes: CI/publicação da revisão 22, legibilidade de textos abreviados, espelho superior parcialmente encoberto, riqueza cenográfica e verificação em hardware. DEV 0.95 continua bloqueada.


### DEV 0.94 — revisão corretiva 23: leitura do cockpit em telas pequenas

A captura 844×390 CSS px da revisão 21 confirma sobreposição parcial do retrovisor central com a barra superior e abreviação da data/hora de chegada. Isolado o conjunto traseiro em grupo SVG próprio; em paisagem de toque larga e baixa (800 px ou mais, até 460 px de altura), a vista traseira é deslocada para a esquerda do HUD, abaixo da barra, sem haste decorativa deslocada. Retrovisores laterais e perfil de motocicleta permanecem inalterados. O painel exibe horário de chegada HH:MM, mantendo data completa e fuso de Brasília no texto acessível/título; manobra GPS pode ocupar duas linhas e os espaços de métricas ficam mais legíveis. Teste Chromium adicional verifica retângulo real da vista traseira em relação à barra e HUD, limites da tela e horário sem recorte horizontal. A validação visual em hardware e o realismo cenográfico continuam pendentes. Revisão 23 registrada em develop sem modificar a publicação da revisão 22 em andamento; não é DEV 0.95.


### DEV 0.94 — revisão corretiva 24: acabamento de cobertura vegetal cartográfica

Biblioteca procedural compartilhada: gramado com variações de solo exposto e manchas em múltiplas escalas; textura distinta de bosque com massas e sombras ilustrativas. No renderizador geográfico, padrões natural, urbano e noturno são aplicados exclusivamente a camadas de cobertura vegetal identificadas como parques, gramados, prados, jardins ou florestas. Camadas não identificadas mantêm a simbologia original; não são criadas árvores, florestas ou edifícios fictícios em rotas reais. A opção de detalhes controla os padrões; o modo leve não aumenta o número de malhas e as seis novas imagens procedurais são geradas uma vez por mapa. Teste unitário da determinismo, distinção e redução de luminosidade, e teste de navegador com polígono vegetal controlado verifica padrões dia/noite e desativação/reativação dos detalhes. Não equivale à reconstrução fotorrealista ou à confirmação de vegetação em campo. CI/publicação da revisão 24 pendentes; revisão 23 em publicação. DEV 0.95 permanece bloqueada.


### DEV 0.94 — correção das revisões 23–24 após workflow #140

Logs do job 143080674169 confirmam timeout de 10 segundos na nova asserção conjunta de retrovisor e previsão de chegada (smoke.cjs:255:1071), após aprovação da banda lateral, radar e demais testes anteriores. O log original não individualiza qual condição falhou. Corrigidos os dois pontos: cálculo do posicionamento da vista traseira em pixels CSS por matriz de transformação do SVG e espaço efetivamente livre entre barra superior, HUD e painel; chegada ocupa toda a linha de métricas em paisagem larga, com espaçamento compacto para manter os controles. A asserção mantém critérios de visibilidade, adiciona limites inferiores e relatório detalhado de retângulos/texto/larguras em caso de falha, salvando a captura mesmo se falhar. Revalidação conjunta das revisões 23 e 24; nenhuma promoção de PROD nem DEV 0.95.


### DEV 0.94 — revisão corretiva 25: acabamento de borda do pavimento geográfico

Reaplicação do plano offline sobre a base 150f84c29cc6 que integra a correção do cockpit. Faixas internas de acabamento de 0,40 m em ambas as bordas da superfície modelada de 7,20 m; duas feições GeoJSON, abaixo das marcações, sem alterar a largura de condução, colisão, geometria física ou inventário de acostamentos reais. Textura procedural de granulação e manchas, variantes diurna/noturna, opacidade ajustada ao estado molhado e alternativa sem textura para a opção detalhes desativada. A cor plana do asfalto também escurece no tema noturno. Testes unitários de determinismo e atenuação, e smoke test das duas feições, padrão diurno/noturno e controle de detalhes. Ainda não representa acostamentos mapeados, defensas reais ou pavimento fotorrealista. Workflow #141 permanece fixado à correção 23–24; revisão 25 não publicada até validação do ciclo anterior. PROD 0.7 e bloqueio DEV 0.95 preservados.


### DEV 0.94 — complemento corretivo da revisão 25: recuperação de infraestrutura OSM

Revisão de infra.js identificou que a posição da última consulta era registrada antes da resposta. Se o Overpass falhasse, a distância mínima de 650 m bloquearia novas tentativas mesmo sem dados. A posição de referência é agora uma cópia da posição efetivamente consultada e só é atualizada após processamento bem-sucedido de uma resposta completa. Falhas preservam o cache anterior e permitem nova tentativa no ciclo existente de 12 s, sem requisições simultâneas. A correção não aumenta o limite de geometria nem cria infraestrutura fictícia. Validação de navegador e publicação pendentes junto da revisão 25.


### DEV 0.94 — revisão corretiva 26: defensas metálicas cadastradas

Consulta OSM limitada de vias com barrier=guard_rail. O modelo compartilhado representa viga galvanizada, nervuras e montantes esquemáticos em ambos os renderizadores. Segmentos de até 12 m; amostragem a cada 2 m rejeita segmentos a menos de 5 m do eixo modelado ou a mais de 40 m. Limites por via, zona e janela de exibição, com redução de peças em modo econômico e descarte ao sair da janela. Não cria defensas sem dados, nem altera colisões, largura da via ou normas de segurança; dimensões e perfil são ilustrativos. Testes de limites geométricos e de rejeição de defesa sobre a pista em OSM controlado. CI/publicação pendentes; workflow da revisão 25 preservado. DEV 0.95 bloqueada, PROD 0.7 preservada.

## DEV 0.95 — desempenho mobile
Resolução Babylon adaptativa no modo automático mobile durante condução local: escala 1,25–2, redução após 1,2 s de quadros lentos e recuperação após 4 s de quadros rápidos. Modos manuais preservados; não altera física, OSM ou geometria. Modo geográfico MapLibre não recebe essa adaptação. Inspecionar treinamento offline em retrato e paisagem; ganhos de FPS dependem do dispositivo e ainda requerem medição física. DEV 0.94 encerrada na revisão 26; revisão 27 dispensada, não implementada.

## DEV 0.96 — carregamento progressivo
A preparação dos veículos de tráfego cede o controle ao navegador entre lotes de dois veículos no modo econômico e quatro no completo, com progresso no painel de carregamento. A missão só é ativada após todos os veículos serem preparados, preservando posições, regras e colisões iniciais. Não altera a geometria OSM nem cria vias; os cenários de treinamento continuam sintéticos. Inspecionar início de missão em retrato e paisagem, treinamento com tráfego e travessia marítima sem tráfego. A construção do terreno e o download de recursos ainda não são progressivos; ganhos de responsividade precisam de medição em dispositivos físicos.

## DEV 0.97 — realismo visual, câmera e fluidez

- **Correção crítica de iluminação.** O asfalto, os acostamentos, o gramado, o terreno externo e as faixas eram gerados com triângulos em ordem invertida; as normais apontavam para baixo e essas superfícies ficavam pretas sob o sol (o `backFaceCulling=false` escondia o erro). A ordem dos índices foi corrigida em `game.js`.
- **`realism.js` (novo).** Camada de renderização carregada antes de `game.js`, sem dependências externas:
  - pipeline cinematográfico Babylon (tone mapping ACES, contraste, vinheta, bloom nas lanternas e postes, FXAA + MSAA 4× em WebGL2, nitidez e granulação sutis) com adaptação de exposição para noite e túneis;
  - céu atmosférico procedural (gradiente zênite/horizonte, disco e halo solar, hora dourada, nuvens fbm animadas, estrelas), névoa e luz ambiente coerentes com o horizonte;
  - reflexos da pintura e do vidro a partir do próprio céu (sonda de reflexão), em vez do HDR de estúdio;
  - sombras em cascata (3 cascatas, 2048 px, PCF) acompanhando a câmera; árvores passam a projetar sombra; fallback ortográfico ajustado em WebGL1/econômico;
  - texturas procedurais contínuas (ruído fbm periódico) para grama e asfalto e variação macro em espaço de mundo via plugin de material, eliminando o padrão quadriculado;
  - copas de árvore suaves e irregulares com oclusão embutida por vértice; colinas distantes no horizonte e tufos de capim e arbustos nas margens (instâncias finas, com exclusão perto de cruzamentos, pedágios e ramais);
  - silhuetas coerentes para hatch, picape e van (vidro dentro da linha de ombro, teto assentado sobre o vidro, sem colunas atravessando o teto, piscas apoiados na carroceria); placas com verso metálico em vez de texto espelhado;
  - câmera de perseguição com mola amortecida (atraso de guinada nas curvas, afastamento e FOV crescentes com a velocidade, olhar à frente, folga sobre o terreno e teto de túnel, vibração sutil em alta velocidade), órbita com arraste do mouse que volta sozinha e zoom pela roda;
  - agrupamento de peças por material em veículos e modelos de vida urbana (~70 → ~20 chamadas por carro) e desativação da seleção por ponteiro a cada quadro;
  - governador adaptativo: se o quadro médio passar de 24 ms por 2,5 s, reduz MSAA/nitidez/granulação, depois bloom e atualização de sombras, por fim a resolução; restaura após 14 s estáveis. `?quality=locked` desativa o governador para inspeção.
- Medição em Chromium/SwiftShader no circuito de treino: chamadas de desenho por quadro de ~1.770 para ~1.300, já incluindo três cascatas de sombra (antes, um único mapa). Malhas ativas de 1.819 para cerca de 1.150, com colinas de horizonte e milhares de tufos de vegetação adicionados (duas chamadas de desenho por instâncias finas).
- `realism.test.cjs` cobre câmera, paleta do céu, governador, silhuetas e texturas. O modo "Mapa 3D" (MapLibre + three.js) das rotas geográficas não foi alterado nesta versão; as melhorias valem para o cenário local Babylon.
- Limites: modelos de veículos, edificações e vegetação continuam procedurais. Paridade visual com jogos comerciais de mundo aberto exige ativos 3D autorais (GLB com LODs e texturas PBR), o que esta entrega não inclui.

## DEV 0.98 — túneis, viadutos, água, cais e armazenamento

- **Túnel (circuitos de estruturas e integrado).** Antes era uma caixa cinza apoiada em campo plano. Agora atravessa um morro procedural com taludes de corte nas aproximações, emboque de concreto, muros de ala, cornija e laje de piso em toda a largura (o gramado não aparece mais dentro do túnel). As células do terreno sobre a boca ficam abertas, para a encosta não fechar a passagem.
- **Viaduto.** Antes, uma laje fina com poucos pilares e vãos implausíveis. Agora tem aterros de aproximação com taludes 1:1,6, encontros, pilares duplos circulares a cada ~22 m (com sapata e travessa), três vigas longarinas, barreiras de concreto e corrimão. São centenas de segmentos agrupados por material em poucas chamadas de desenho.
- **Água.** Shader próprio com ondas somadas por direção e vento, Fresnel, reflexo do céu atual, brilho especular do sol e névoa. Substitui o plano azul liso no canal da balsa, na baía do Rio e nos corpos d'água do OSM.
- **Cais e pátio.** Muros de cais com defensas e cabeços nas bordas do canal navegável; pátio portuário com placas de concreto e juntas.
- **Modo baía (Rio–Niterói).** O plano do mundo é água; armazéns, edificações, terminais e postes mapeados recebem plataformas de cais e não flutuam mais. Sem uma máscara terra/água confiável offline, as margens reais ainda não são reproduzidas.
- **Iluminação.** A luz hemisférica é atenuada quando há reflexo do céu, para evitar superfícies claras "lavadas"; o chão aberto passa a ter textura em escala métrica, com tom do bioma.
- **Armazenamento.** O saldo e as entregas salvos aparecem no painel logo ao abrir o jogo (antes mostravam R$ 0 até iniciar uma missão).

## DEV 0.99 — veículos 3D licenciados, cidade do mapa real, cockpit integrado, áudio e trilha

- **Cenário local como padrão.** "Simulador 3D local" passa a ser o cenário padrão em todas as missões, então as melhorias visuais valem também nas rotas reais. O "Mapa geográfico 3D · OSM" (MapLibre + three.js) continua como opção. Nele, o carro é apoiado no relevo, o que o fazia sumir na encosta em trechos de túnel, como na Serra do Mar.
- **Túneis reais do OSM.** No cenário local, cada túnel mapeado ganha o mesmo envoltório dos circuitos de treino: morro com taludes de corte, emboque, muros de ala e cornija. A rotina `tunnelEnvelope` é compartilhada entre treino e OSM.
- **Veículos GLB licenciados (CC-BY-4.0).**
  - Dez carros do "Generic passenger car pack" (Comrade1280) e o "Generic Town Bus" (own.guest).
  - Os pacotes foram separados por veículo, orientados com a frente em +Z, convertidos para metros e tiveram as texturas convertidas para WebP 1024 px (`tools/build-vehicles.mjs`, `tools/build-bus.mjs`). Total: ~8 MB, contra ~30 MB dos originais.
  - O hatch do jogador usa o modelo hatchback. O tráfego varia entre hatchback, compacto, sedã, perua, cupê, minivan, picape, SUV e off-road; os ônibus usam o modelo do ônibus urbano.
  - As rodas do GLB seguem o esterçamento, a rotação e a suspensão simulados. Ambulância, polícia, caminhão e moto mantêm a carroceria procedural. No modo econômico, o tráfego continua procedural. `?glb=off` desativa os modelos.
  - Créditos em `assets/vehicles/CREDITS.md` e em Configurações → Créditos dos modelos 3D.
- **Edificações do OSM.**
  - O filtro de recuo baixou de 6 m para 4,6 m do eixo, e a consulta passou de 100 para 220 prédios; as ruas estreitas deixam de ficar vazias.
  - Cada prédio é classificado em casa, edifício residencial, loja, torre comercial envidraçada, galpão ou prédio institucional. Cada tipo tem fachada com janelas por andar e térreo próprio (porta, vitrine, portão de enrolar), vidro e telhado próprio: cerâmica de quatro águas, laje com platibanda e caixa d'água, ou telha metálica.
  - Há calçada de concreto em volta e, nas casas, muro com portão voltado para a via. As janelas acendem à noite.
  - As peças são agrupadas por material em cada bloco do mapa.
- **Baía do Rio.**
  - A água fica restrita ao trecho da ponte, identificado pelo nome da via nos passos do roteamento, com terra firme antes e depois. Sem nome de ponte disponível, todo o percurso é tratado como baía, como antes.
  - Os blocos retos de guarda-corpo de 42 m, que atravessavam a pista nas curvas, foram trocados por uma barreira contínua de concreto que acompanha a curva.
- **Cockpit integrado.**
  - A arte preenche toda a largura (`slice`). Na câmera interna, a banda inferior vira o painel digital curvo do carro (vidro, reflexo, perspectiva) e os instrumentos duplicados da arte vetorial são ocultados.
  - O volante fica à frente do painel, e a cabine balança e inclina com a aceleração lateral.
  - A câmera interna ganha inclinação e deslocamento de cabeça nas curvas.
- **Áudio.**
  - Motor em camadas (dente de serra, quadrada sub-oitava e harmônico), com saturação suave e filtro que abre com o acelerador. Somam-se ruído de admissão, chiado de pneu em curvas fortes, rodagem e vento mais presentes, tráfego amplificado e compressão de barramento.
  - Trilha sonora original gerada em tempo real, com groove de bossa/samba: progressões com pad, baixo sincopado, clave, ganzá, bumbo suave e frases melódicas com eco. Botão "Trilha: on/off" nas configurações.

## DEV 0.99.1 — frota procedural redesenhada a partir de fotos de referência

- **Modelos GLB fora do padrão.** Desativados por padrão: na integração, havia pneus fora do eixo, carros com a orientação invertida e o ônibus sem troca. Os modelos continuam no repositório e podem ser testados com `?glb=on`.
- **Ônibus invisível (bug antigo).** Os ônibus do tráfego usavam um "modelo de vida" sem peças definidas e ficavam invisíveis. Agora há um ônibus urbano de piso alto com saia amarela, faixa roxa, faixa de janelas escura, teto claro com unidade de ar-condicionado e duas portas à direita. Tem também para-brisa, letreiro de destino iluminado, espelhos em haste, lanternas, número de frota e caixas de roda.
- **Viatura.** SUV azul e branca com faixa cinza, giroflex vermelho e azul, para-choque de impulsão, "POLÍCIA" nas portas e "190" no paralama. Sem brasões nem emblemas.
- **Ambulância.** Furgão com baú, faixa vermelha, "AMBULÂNCIA" nas laterais, cruz traseira e giroflex.
- **Caminhão.** Passa a ser um caminhão-tanque: cabine avançada branca com defletor, para-sol e grade, tanque cilíndrico de aço inox com cintas, passarela e escada, tanques de combustível cromados e para-lamas. Lanternas, faróis e setas usam os materiais do simulador, então freio e pisca continuam funcionando.
- **Moto.** Vira uma moto de entrega: motor, escapamento cromado, garfo, para-lama, faróis e baú branco com faixa refletiva. As motos do tráfego ganham piloto com faixa de alta visibilidade.
- **Patinete elétrico** (atores urbanos). Deck escuro com fitas de LED azuis, coluna alta, faróis duplos, lanterna e piloto de capacete com viseira.
- **Hatch.** Linha de cintura ascendente, capô mais alto, para-brisa inclinado, teto que se estende sobre a coluna B e tampa traseira curta. As rodas ficam alinhadas ao paralama, com caixas de roda escuras (vale também para van e picape).
- Todos os desenhos são genéricos e originais, inspirados em proporções de fotos de referência, sem marcas, logotipos ou brasões.

## DEV 0.99.2 — carrocerias curvas, motoristas e cockpit moderno

- **Carrocerias curvas.** Ônibus, viatura, ambulância, cabine do caminhão-tanque, moto de entrega e patinete deixam de ser caixas. Agora são cascos de seção arredondada, com raio de canto, estreitamento do teto (tumblehome) e cantos de planta arredondados. As faixas de pintura (saia, faixa, janelas, teto) são fatias do mesmo casco, então a superfície fica contínua.
- **Vidros semitransparentes.** O vidro automotivo dos carros e o dos modelos detalhados deixam ver o interior.
- **Pessoas.** Figura humana arredondada, montada por articulações (cápsulas entre ombro, cotovelo, mão, quadril, joelho e pé), com mãos, sapatos, cabelo ou capacete com viseira. Aparece como motorista em hatch, van, picape, caminhão-tanque, viatura (dupla), ambulância e ônibus (com passageiros), como piloto na moto do jogador e nas do tráfego, e em pé no patinete. A figura do motorista do jogador some na câmera cockpit.
- **Cockpit moderno.** As informações da banda inferior foram integradas aos painéis do próprio cockpit: o quadro digital atrás do volante mostra velocidade, limite, marcha e assistências, e a tela central flutuante reúne alertas, faixa e manobra, missão, mapa, chegada e controles. O conjunto ganhou luz ambiente, acabamento em madeira, saídas de ar, console e volante escurecido. Vale no modo paisagem; no retrato, a banda tradicional continua.

## DEV 0.99.3 — retorno, vias transversais e baias de carga

- **Retorno e sentido contrário.** Com a assistência de faixa ligada, abaixo de ~10 km/h, segure a esquerda (A/←) por cerca de 1 s ou toque em **U**: o veículo faz a manobra em U e passa para a faixa da direita da pista oposta. A condução segue nos dois sentidos (curvatura, faixa e limites espelhados), e o GPS só avisa "contramão" quando você se afasta do objetivo. A manobra não é liberada em praças de pedágio, rotatórias, ramais, circuito fechado nem na travessia marítima.
- **Edifícios e vias reais.** A consulta ao OSM foi dividida em duas: infraestrutura numa, edifícios e ruas noutra, com cotas próprias para cada grupo. Antes, em áreas densas como o centro do Rio, pontes, trilhos e postes ocupavam quase todo o limite de 220 elementos, e quase nenhum edifício era desenhado. O tempo de consulta subiu de 8 para 20 s, há espelhos de Overpass como alternativa e a atualização acontece a cada 420 m, mantendo 5 blocos em memória.
- **Continuidade das vias.** As ruas e avenidas transversais do OSM (de vias expressas a ruas de serviço) agora aparecem em asfalto, com meio-fio e calçadas. Elas são cortadas na borda da pista principal, para que o cruzamento fique contínuo. Os viadutos transversais (pontes do OSM) continuam no mesmo processamento e agora têm cota própria.
- **Baias de carga e descarga.** Na coleta e na entrega há agora um recuo de 3,4 m à direita, com transições suaves, tracejado, zebrado amarelo, meio-fio, calçada e placa "E · CARGA E DESCARGA". O limite lateral da assistência de faixa se amplia ali, então dá para sair da faixa e parar fora do fluxo. O anel de parada fica dentro da baia.
- **Prédios variados, ancorados no terreno.** Cada edifício escolhe uma entre várias fachadas do seu tipo:
  - apartamentos: sacadas, pastilha, guarda-corpo de vidro, brises, tijolinho ou faixas coloridas;
  - escritórios: pele de vidro azul, verde ou bronze, ou concreto;
  - casas: grades, venezianas ou tijolo;
  - comércio: vitrines, portas de aço e toldos com letreiro;
  - prédios públicos: arcos.
  As tags do OSM têm prioridade: `building:material` (brick, glass, concrete, tile), `building:colour`, `roof:colour` e `roof:shape` (gabled, hipped). Os telhados variam entre cerâmica, fibrocimento e laje. Os prédios ao longo da rota vêm por um corredor (polilinha) de 175 m, mais próximos primeiro, até 450 por trecho. A base acompanha o terreno modelado e tem um embasamento de concreto, então nada flutua nem afunda.
- **Praças, parques e calçadas.** `leisure=park/garden/playground/pitch`, `place=square`, gramados e áreas de pedestres aparecem com piso ou grama, meio-fio e árvores. Onde há prédios, a pista principal ganha calçada contínua com meio-fio, interrompida nos cruzamentos mapeados e nas baias.
- **Trens, metrô e aviões.** Trilhos de superfície ou elevados do OSM (rail, metrô, VLT, bonde) recebem uma composição que vai e volta. Perto de pistas de pouso do OSM, um avião faz a aproximação com rampa de 3°, toca o solo e desacelera, alternando a cabeceira.
- **Água.** Nove ondulações com proporções irracionais e duas camadas de ruído de gradiente, com atenuação por distância (LOD pelo tamanho do pixel). Isso elimina o moiré e as listras repetidas. A água também ganhou cor de crista, espuma discreta e reflexo limitado.

## DEV 0.99.4 — rodada de gráficos guiada por skills

Skills de gráficos de terceiros (licença MIT) foram instalados em `.claude/skills/`: 15 da coleção **scottstts/Threejs-Awesome-Graphics-Agent-Skills** e o **threejs-aaa-graphics-builder** de **majidmanzarpour/threejs-game-skills**. Exemplos com material GPL e imagens pesadas ficaram de fora. A rodada seguiu a ficha visual de 10 critérios do aaa-graphics-builder e atacou primeiro os pontos mais fracos, que eram Materiais e Mundo.

- **Asfalto molhado** (precipitation-surfaces): a pista reage à chuva em etapas. Com pouca chuva, o asfalto escurece e a rugosidade cai, gerando reflexo. Com chuva forte, surgem poças por máscara de ruído no espaço do mundo, quase espelhadas e com a normal achatada, e gotas formando anéis concêntricos analíticos que somem com a distância. O efeito vale para pista, acostamento, ruas do OSM e baias, e acompanha o clima do jogo (seco, chuva, tempestade ou o tempo local).
- **Pontes sobre o mar** (Rio–Niterói): as barreiras New Jersey ganharam textura de concreto envelhecido, com juntas a cada 6 m, escorrimento de chuva e faixa escura na base. A ponte recebeu postes de 11 m a cada 45 m, com braço e luminária que acende à noite, juntas de dilatação a cada 60 m e navios fundeados na baía (graneleiros e petroleiros com casco arredondado, superestrutura, chaminé e guindastes), tudo instanciado.
- **Exposição** (exposure-color-grading): a adaptação do olho ficou assimétrica. Ao sair do túnel a exposição fecha rápido; ao entrar no escuro ela abre devagar.
- **Personagens** (procedural-geometry): o tronco agora é moldado (peito mais largo que a cintura) e tem gola.
- **Medidas** (entropia de cor, densidade de bordas e contraste, com HUD fora do quadro): na ponte, a densidade de bordas passou de 0,009 para 0,049, a entropia de 3,52 para 4,13 e o contraste de 104 para 125.

## DEV 0.99.5 — pontes por tipo, recuo das casas, abrigos, bicicletas, interiores e carregamento leve

- **Novos skills gratuitos (MIT) em `.claude/skills/`:**
  - de **MengTo/Skills**: `model-procedural-3d-cars` (carros a partir de pontos de referência, com caixas de roda, vidros, faróis embutidos, cabine e níveis de detalhe), `rig-modular-characters`, `optimize-threejs-games`, `build-mobile-threejs-games`, `build-japanese-driving-towns` e `build-custom-car-garages`;
  - `vehicle-tape-drawing` (**josazar/skill-endless-scene**);
  - `threejs-asset-pipeline` (**CloudAI-X/threejs-skills**).
- **Pontes conforme o tipo no OSM** (`bridge:structure`, ou o nome como pista):
  - **estaiada**: pilone em A (um no meio ou dois a 1/3 do vão) e leque de estais dos dois lados;
  - **pênsil**: duas torres, cabo principal parabólico e pendurais;
  - **arco**: arcos metálicos com pendurais e contraventamento;
  - **treliça**: banzos, montantes, diagonais e pórticos;
  - **viga ou viaduto**: pilares até o terreno.
  - A travessia Rio–Niterói ganhou viga-caixão sob o tabuleiro e pilares duplos dentro d'água a cada junta.
- **Recuo das casas:** prédios que caíam sobre o acostamento ou a calçada são afastados até o alinhamento (acostamento + calçada de 3,2 m). Casas recebem mais 3,2 m de recuo frontal, com muro e portão metálico. Prédios muito sobre a pista continuam descartados.
- **Abrigos de ônibus:** agora ficam ao longo do meio-fio, com cobertura arredondada, vidro ao fundo e na lateral, painel com as linhas, banco de frente para a via e poste com placa de ônibus.
- **Bicicletas e pessoas:**
  - Ciclistas usam bicicleta de verdade: quadro em tubos, rodas raiadas com pneu, coroa, pedais, bagageiro e luzes, com o ciclista de capacete pedalando.
  - Pedestres caminham e têm tronco com peito e abdômen.
- **Carros por dentro:** painel com capô dos instrumentos e tela central, console, retrovisor interno, bancos dianteiros com encosto e apoio de cabeça, e banco traseiro. Nas rodas, disco de freio girando com o cubo e pinça vermelha fixa na manga. O vidro ficou um pouco mais escuro, para não mostrar as junções do teto.
- **Carregamento mais leve:**
  - MapLibre (0,8 MB) e three.js (0,7 MB) só baixam quando o Mapa 3D é aberto pela primeira vez.
  - O serializador glTF só baixa ao exportar a cena.
  - O WASM do Havok (2 MB) baixa quando o navegador fica ocioso, depois que a tela inicial aparece.
  - No total são cerca de 1,7 MB a menos antes da primeira tela, e 2 MB do Havok passam para depois dela.
