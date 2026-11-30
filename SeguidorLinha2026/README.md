# Robô seguidor de linha — IFC

## 1. Objetivo e escopo
Firmware experimental para Arduino Uno, quatro sensores digitais e dois motores, baseado no arquivo original `Teste_3_PID_GPT.ino` e nas fotografias fornecidas. A pinagem foi preservada. O firmware não foi compilado com Arduino CLI nem testado no robô; os parâmetros são iniciais, não uma garantia de completar a competição.

![Pista fornecida](pista.png)

## 2. Componentes
| Quantidade | Peça | Função |
|---|---|---|
| 1 | Arduino Uno R3 compatível | ATmega328P, controle e comunicação USB |
| 1 | YL-70 | Comparação de quatro sinais IR; quatro ajustes de sensibilidade |
| 4 | YL-73 (identificação visual provável) | Emissor e receptor infravermelho reflexivo |
| 1 | L298N | Ponte H dupla, controle PWM e direção |
| 2 | Motores DC TT com redução | Tração diferencial; tensão nominal a confirmar |
| 2 | Rodas de tração | Movimento |
| 1 | Roda giratória | Apoio dianteiro |
| 1 | Suporte de seis pilhas AA | 9 V nominais se alcalinas em série |
| 1 | Chassi | Estrutura |
| 1 | Interruptor aparente | Liga/desliga, ligação a confirmar |
| diversos | Fios Dupont, capacitores, fixações | Interconexão e montagem |

O CI da YL-70 parece ser um LM339, mas a inscrição não está legível. Os LEDs D1–D4 provavelmente indicam canais e D5 alimentação; confirmar na placa. O emissor IR transparente pode não ser visível a olho nu; uma câmera de celular pode detectá-lo, dependendo do filtro.

## 3. Ligações
Pinagem extraída do código original, não verificada eletricamente:

| Arduino | Destino lógico |
|---|---|
| A0 | Saída YL-70 do sensor mais à esquerda |
| A1 | Centro-esquerda |
| A2 | Centro-direita |
| A3 | Mais à direita |
| D11 | ENA |
| D9 | IN1 |
| D10 | IN2 |
| D6 | ENB (D3 espelhado) |
| D8 | IN3 |
| D7 | IN4 |
| 5V | VCC da YL-70 (confirmar) |
| GND | Terra comum |

Cada sensor conecta a INn, GND e VCC da YL-70. A foto mostra essas inscrições nos conectores superiores; a pinagem inferior está encoberta. Não confiar apenas nas cores dos fios. A0–A3 são usados como entradas digitais, não analógicas. A ponte H tem OUT1/OUT2 para um motor e OUT3/OUT4 para o outro. Remover jumpers ENA/ENB somente se esses pinos forem efetivamente comandados pelo Arduino; não confundir com jumper do regulador 5 V.

### Alimentação
- Pilhas alimentam a entrada de potência do L298N, respeitando tensão e corrente dos motores. L298N tem queda de tensão variável e dissipa calor.
- Arduino pode ser alimentado por USB durante diagnóstico ou por alimentação adequada em VIN/conector DC. Não aplicar 9 V ao pino 5V ou à YL-70.
- Usar terra comum entre Arduino, YL-70 e driver. Não unir duas saídas reguladas de 5 V; verificar o jumper do regulador do L298N antes de conectar alimentação lógica.
- Confirmar a tensão nominal dos TT; PWM não elimina picos de tensão acima da especificação. Verificar tensão sob carga, especialmente com pilhas alcalinas.
- Desligar pilhas e USB antes de alterar fios. Evitar curtos com pontas do multímetro. Não medir corrente diretamente entre positivo e negativo.

## 4. Diagnóstico antes de gravar
1. Preservar o arquivo original. O upload substitui o programa existente; o arquivo recebido pode não ser exatamente o firmware atualmente gravado.
2. Suspender rodas. Conferir se a roda esquerda gira livremente com alimentação desligada.
3. Medir VCC/GND da YL-70: espera-se aproximadamente 5 V se alimentada pelo Uno. Na foto ligada não se vê LED aceso na YL-70, mas isso não prova falta de energia.
4. Verificar continuidade dos fios com alimentação desligada. Confirmar os dois fios de cada motor e os conectores ENA/ENB.
5. Se necessário trocar os pares completos dos motores entre as saídas do driver, com alimentação desligada. Se a falha mudar de roda, investigar canal, controle e programa; se permanecer na mesma roda, investigar motor e fios. Testar com comando de motor conhecido, pois a lógica original pode parar uma roda intencionalmente.

## 5. Instalação e comandos
Abrir `SeguidorLinhaFinal/SeguidorLinhaFinal.ino` na Arduino IDE, selecionar Arduino Uno e porta correta, verificar/compilar e enviar. Abrir monitor serial em 115200 baud. O firmware inicia em r (seguindo a linha), com 2 s de LED piscando antes de andar. Comandos de uma letra:

| Comando | Ação |
|---|---|
| s | Para e exibe sensores |
| m | Motor esquerdo 1 s, pausa 0,5 s, direito 1 s, para |
| r | Inicia seguimento |
| x | Para imediatamente no próximo ciclo |

Usar `m` com rodas suspensas. Se esquerda/direita estiverem trocadas, mudar `swapMotors`. Se uma roda girar para trás, mudar `invertLeft` ou `invertRight` conforme a roda física. Se motor não partir, verificar driver e tensão antes de elevar PWM. O firmware já liga em `mode='r'`; para voltar a ligar parado, troque para `mode='s'`. A partida é automática, então use procedimento de largada seguro e confirme o regulamento. Abrir monitor serial pode reiniciar o Uno.

## 6. Calibração dos sensores
Com `s`, aproximar piso branco e fita preta de cada sensor. `raw` mostra níveis elétricos e `black` mostra detecção normalizada. Em fundo branco espera-se `black=0000`; sobre preto, o canal correspondente deve ser 1. Se todos estiverem invertidos, alterar `BLACK` de HIGH para LOW. Se somente um estiver invertido, investigar ligação e comparador antes de alterar software. Ajustar cada potenciômetro lentamente até alternar de forma confiável. Confirmar que A0 é esquerda olhando no sentido de avanço; a vista inferior pode espelhar a ordem. Reordenar `sensorPins` se necessário. Fixar todos à mesma altura; experimentar 3–8 mm e ajustar ao alcance real. Espaçamento depende da largura da fita; evitar regiões cegas. Não assumir que LEDs acesos significam preto.

## 7. Algoritmo
Pesos iniciais -3, -1, +1, +3; média em ponto flutuante dos sensores ativos. Se o espaçamento físico não for uniforme, ajustar pesos proporcionalmente às posições medidas. Erro positivo significa linha à direita. Motor esquerdo acelera e direito desacelera. O controlador usa P + I + D com intervalo real em segundos, derivada filtrada, integral limitada e Ki inicialmente zero. A velocidade cai em curvas. Não há encoder: PWM não equivale a velocidade medida.

| Estado | Comportamento |
|---|---|
| TRACK | Controle PD/PID em linha normal |
| GAP | Até 180 ms sem linha, segue com pequena correção anterior |
| SEARCH | Busca na última direção conhecida; se nenhuma, segue lentamente |
| CROSS | Padrão ambíguo, segue reto por até 300 ms |
| LOST SEARCH | Sem linha, gira procurando indefinidamente (não para) |
| CROSS | Padrão ambíguo: segue reto e reavalia; nunca para automaticamente |

A máscara usa ordem esquerda→direita. Três ou quatro sensores ativos ou pares não contíguos são tratados como ambiguidade, não como prova de cruzamento. Uma linha larga também pode gerar esse padrão. Não há parada automática: o robô continua correndo até o comando x ou o reset. O controle roda nominalmente a 100 Hz, telemetria a 10 Hz.

## 8. Estratégia para a pista
A imagem indica largada 0 rumo à esquerda, curvas grandes no lado esquerdo (1–2), ondulações no topo (2–3), retorno e curva em U (3–4), cruzamentos e laços à direita (5–8), trecho tracejado (8–9) e retorno inferior. Os números verdes parecem marcadores de trechos; não há evidência de que devam ser detectados pelo robô. Não foram fornecidos dimensões, largura da linha, comprimento das lacunas nem regulamento completo.

- Curvas e ondulações: reduzir BASE e ajustar KP/KD para evitar oscilações.
- Cruzamentos: seguir reto na direção de chegada é uma hipótese de percurso coerente com os laços desenhados; confirmar com regulamento. Não contar cruzamentos para navegar sem validar sensores.
- Tracejado: ajustar GAP_MS para cobrir a maior lacuna sem confundir perda real. Estimar tempo = comprimento da lacuna / velocidade real, com margem. A linha precisa reaparecer entre lacunas para reiniciar o temporizador.
- Curvas fechadas: testar SEARCH_PWM e LOST_MS; busca por giro pode sair da pista se a linha for perdida numa reta. Manter limites conservadores.
- Não há detecção automática de chegada ou contagem de voltas: requer regra de chegada e sinal identificável. Usar comando x ou interruptor.

## 9. Ajustes iniciais
| Constante | Inicial | Ajuste |
|---|---:|---|
| KP | 25 | Aumentar se demora a corrigir; reduzir se oscila |
| KI | 0 | Manter zero inicialmente |
| KD | 0,12 | Aumentar gradualmente se oscila; reduzir se reage a ruído |
| BASE | 120 | Começar em 90–120 |
| MAX_PWM | 180 | Limite inicial; respeitar motores |
| CURVE_MIN | 85 | Ajustar ao mínimo que move o robô |
| SEARCH_PWM | 100 | Giro de recuperação |
| GAP_MS | 180 | Medir lacunas |
| CROSS_MS | 300 | Medir travessia |
| LOST_MS | 1200 | Limite de segurança |
| TRIM_LEFT/RIGHT | 0 | Compensação empírica de motores |

Os ganhos não são diretamente comparáveis ao código antigo, que calculava derivada por amostra. Ajustar uma variável por vez, registrar resultados. Não aumentar velocidade antes de completar o percurso lentamente.

## 10. Plano de testes
- [ ] Alimentação estável e LEDs verificados.
- [ ] Cada sensor muda individualmente entre preto e branco.
- [ ] Motores funcionam independentemente e no sentido correto.
- [ ] Reta: linha centralizada, correções simétricas.
- [ ] Curva para cada lado e ondulações sem perda.
- [ ] Cruzamento isolado: mantém direção.
- [ ] Tracejado: atravessa todas as lacunas.
- [ ] Linha removida: para dentro do limite.
- [ ] Percurso completo em baixa velocidade, depois repetir e medir tempo.

## 11. Melhorias opcionais
Suporte rígido regulável para sensores, organização dos fios longe das rodas, capacitores de 100 nF nos terminais dos motores se ausentes, pilhas NiMH adequadas, driver TB6612FNG ou DRV8833 dimensionado pela corrente de bloqueio, barra analógica de sensores e encoders. Não é necessário substituir o Uno. Priorizar reparo da alimentação e motor antes de comprar peças.
