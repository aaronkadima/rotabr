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
