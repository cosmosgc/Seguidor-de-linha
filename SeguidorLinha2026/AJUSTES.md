# Seguidor de linha — pista 2026

Hardware mantido: Arduino Uno, quatro saídas digitais do YL-70 e L298N.
Os valores são um ponto de partida; a imagem não informa escala da pista,
velocidade real, espaçamento dos sensores ou aderência.

O sketch em uso fica em `SeguidorLinhaFinal/SeguidorLinhaFinal.ino`;
a IDE exige que a pasta do sketch tenha o mesmo nome do arquivo `.ino`.
Selecione a placa **Arduino Uno**.

## Antes da primeira volta

1. Os sensores devem estar em **A0, A1, A2, A3, da esquerda para a direita**,
   olhando no sentido de marcha. Ajuste a altura e os potenciômetros do módulo
   para distinguir a linha preta do fundo, inclusive nas curvas.
2. Abra o monitor serial em **115200 baud** e envie `s`. `raw` mostra os níveis
   elétricos; `black` mostra a leitura filtrada, ambos da esquerda para a direita.
   Sobre branco deve aparecer `black=0000`; `1` significa preto.
   Se a leitura estiver invertida, altere `BLACK` para `LOW`.
3. Com as rodas suspensas, envie `m`: roda esquerda para frente por 1 segundo,
   pausa de 0,5 segundo, roda direita para frente por 1 segundo.
   Corrija `swapMotors` se os lados estiverem trocados e `invertLeft` /
   `invertRight` se o sentido estiver invertido. Esses dois últimos ajustes
   se referem aos lados físicos após a troca.
4. No L298N, remova os jumpers de ENA/ENB para usar PWM nos pinos 11 e 6
   (nesta montagem o enable direito esta no D6; o D3 recebe o mesmo PWM).
   Arduino e driver precisam de GND comum.
5. Posicione o robô com a linha entre os sensores centrais e ao menos um deles
   detectando preto. Ligue: ele já inicia em `r` após 2 s de LED piscando.
   `x` interrompe os motores imediatamente, sem esperar a rampa de velocidade. O teste `m` também termina sozinho.

## O que mudou

- Controle a cada 5 ms e filtro de duas leituras contra pulsos isolados.
- PD com derivada filtrada e reiniciada após falhas/cruzamentos.
- Velocidade menor quando a linha está lateral ou muda rapidamente.
- Pequena ré da roda interna em curvas fortes, passando por zero na inversão.
- Três sensores **adjacentes** ativos continuam indicando posição da linha;
  quatro sensores ou grupos separados acionam a travessia de cruzamento.
- No cruzamento, mantém o rumo de entrada e espera uma linha estável para
  retomar o PD. A decisão é uma heurística: quatro sensores digitais não
  distinguem perfeitamente cruzamentos, manchas e linhas muito largas.
- No tracejado, avança brevemente sobre o branco. Quando a linha some por uma
  borda, começa a busca mais cedo. Sem reencontro, passa a girar procurando após `LOST_MS` (não para de vez).
- Após uma saída central e um branco curto reencontrado, ativa `DASH`: mantém
  velocidade de 95 PWM e usa ganhos menores nos traços. Em `DASH GAP`, avança
  sem manter a correção lateral antiga, por até `DASH_GAP_MS`.
  Uma linha contínua por `DASH_LINE_MS` restaura o PD normal para as curvas.
- Aceleração gradual, desaceleração mais rápida e telemetria sem espera por
  espaço no buffer serial.

## Ajustes na pista, um de cada vez

| Comportamento | Ajuste inicial |
| --- | --- |
| Oscila nas retas | Reduza `KP` em passos de 2–3; depois teste `KD` em passos de 0,02 |
| Escapa para fora das curvas | Reduza `BASE`; confira ordem dos sensores e direção da correção antes de aumentar `KP` |
| Roda interna não gira na ré suave | Verifique atrito e PWM mínimo real; ajuste `REVERSE_MAX` e ganhos com cuidado |
| Ré atrapalha o robô | Use `REVERSE_MAX = 0` |
| Oscila durante o tracejado | Observe `DASH` / `DASH GAP`; ajuste `DASH_KP` e `DASH_KD` antes de alterar os ganhos normais |
| Inicia busca entre dois traços | Confira velocidade e ajuste `DASH_GAP_MS` (ou `GAP_MS` antes de reconhecer o tracejado) em passos de 20 ms |
| Demora a reagir quando sai de uma curva | Reduza `EDGE_GAP_MS` em passos de 5 ms |
| Sai do cruzamento seguindo o ramo errado | Confira geometria/altura dos sensores; ajuste `CROSS_MIN_MS` em passos de 5 ms |
| Para ainda sobre um cruzamento válido | Verifique leituras e movimento; aumente `CROSS_MAX_MS` se necessário |
| Um motor é consistentemente mais fraco | Aumente o `TRIM` desse lado em passos de 2 |

`GAP_MS` / `DASH_GAP_MS` devem superar o tempo para atravessar **um espaço branco** do tracejado,
não o trecho tracejado inteiro. Cada traço reconhecido encerra a perda anterior.
`LOST_MS` limita uma perda contínua; `CROSS_MAX_MS` limita uma travessia ambígua.
`DASH_LINE_MS` define quanto tempo de preto contínuo encerra o modo tracejado;
não é o tempo do percurso inteiro. O reconhecimento usa somente os sensores,
sem conhecer coordenadas ou números de setores.
Trims também afetam cruzamentos, tracejado e o teste de motores.

Comece com os valores fornecidos. Depois de completar voltas consistentes,
aumente `BASE` em passos de 5. Os números/marcadores verdes da imagem não são
usados para navegação; não há detecção automática de chegada ou contagem de voltas.
