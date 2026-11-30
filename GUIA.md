# Guia — robô e simulador Seguidor de Linha 2026

## 1. Abrir o simulador

Nesta instalação do Nginx:

**http://localhost:3000/Jumper/Seguidor%20de%20linha/**

De outro computador que já tenha acesso ao Nginx, substitua `localhost` pelo
endereço do servidor. Os caminhos da aplicação são relativos.

O simulador é uma página estática: basta o Nginx servir esta pasta. Não precisa
de PHP, Node, banco de dados ou conexão externa para funcionar no navegador.
O Nginx atual já usa a porta **3000** e reconhece `index.html`.
Abra pelo endereço HTTP, não com duplo clique no HTML (`file://`).

## 2. Primeira simulação

1. Aguarde a mensagem **Pronto**.
2. Mantenha **Largada · sentido da seta**. O robô começa na reta inferior,
   apontando para a esquerda.
3. Clique em **Correr** ou pressione `R`.
4. Acompanhe os quatro sensores, o estado do firmware, os PWM e o monitor serial.
5. Use **Pausar** para congelar a simulação; **Continuar** retoma a execução.
6. Use **Parar** ou `X` para enviar a parada ao Arduino virtual.
7. **Reiniciar** reinicializa o Uno, o tempo e a trajetória na posição selecionada.

### Posicionar o robô

- Clique na imagem: coloca o eixo das rodas naquele ponto e interrompe a execução.
- Clique e arraste: a posição inicial do arrasto define o eixo; a direção do
  arrasto define para onde a frente aponta.
- O controle **Orientação** permite ajuste fino: `0°` direita, `90°` baixo,
  `180°`/`-180°` esquerda, `-90°` cima.
- Há posições prontas para ondulações, cruzamento, tracejado e curva inferior.
- Posicione os sensores frontais sobre a linha; com todos no branco, o firmware
  atual interrompe a partida.

O rastro azul é apenas a trajetória percorrida. Não participa das leituras.

## 3. O que realmente está sendo executado

Este simulador **executa as instruções de máquina do firmware compilado**.
Não é uma reescrita do PD em JavaScript nem uma animação que força o robô a
seguir um caminho.

Fluxo:

```text
pista.png
   ↓ amostragem da imagem em quatro posições
níveis digitais nos pinos A0, A1, A2, A3
   ↓
ATmega328P a 16 MHz emulado pelo AVR8js
   ↓ firmware SeguidorLinha.hex
PWM + direção nos pinos do L298N
   ↓
modelo de duas rodas independentes
   ↓
posição/ângulo → nova leitura dos sensores
```

- O `.ino` é compilado para **Arduino Uno / ATmega328P**.
- A emulação inclui CPU, timers, interrupções, GPIO e serial.
- O processamento roda em um **Web Worker**, separado da interface.
- Sensores e física são atualizados a cada **2 ms simulados**; o firmware mantém
  seu próprio período de controle de 5 ms.
- O relógio do Arduino é o simulado: reduzir o ritmo não altera os ganhos nem
  os tempos definidos no código.
- O valor **efetivo** informa quanto tempo simulado passa por segundo real.
  Um computador lento ou uma aba em segundo plano pode ficar abaixo do ritmo
  escolhido. O programa reduz o avanço, em vez de pular ciclos do firmware.

### Mapeamento do hardware virtual

| Função | Pino do Uno |
| --- | --- |
| Sensores, da esquerda para a direita | A0, A1, A2, A3 |
| PWM motor esquerdo — ENA | 11 |
| Direção motor esquerdo — IN1, IN2 | 9, 10 |
| PWM motor direito - ENB | 6 (D3 espelhado) |
| Direção motor direito — IN3, IN4 | 8, 7 |
| Serial | 115200 baud |

Um `.hex` importado deve usar esse mapeamento. Se você alterar os pinos do `.ino`,
adapte também `readMotors()` e `updateSensors()` em `simulador/engine.js`.
O simulador representa os motores corretamente ligados a esses canais;
inversões/trocas configuradas no firmware também alteram seu comportamento aqui.

## 4. Leitura da pista

A imagem original é utilizada em resolução nativa. A leitura considera pixels
escuros e aproximadamente neutros. As marcações verdes são excluídas pelo filtro
de cor; título, logotipos e ícone do visualizador ficam fora da região de leitura.
Cada sensor amostra cinco pontos muito próximos, aproximando uma pequena área
óptica.

- LED verde no painel/canvas: sensor virtual está sobre preto.
- `black=...`: leitura **filtrada pelo firmware**, da esquerda para a direita.
- `raw=...`: nível elétrico lido no Arduino.
- Os LEDs podem mudar alguns milissegundos antes de `black`, devido ao filtro
  e ao intervalo de 100 ms da telemetria.
- A caixa **Nível elétrico sobre preto** simula a polaridade da saída do módulo.
  Ela deve corresponder a `BLACK` no `.ino`.

## 5. Ajustar o modelo ao robô físico

Os controles laterais alteram a **mecânica e os sensores simulados**. Eles não
reescrevem `KP`, `KD`, `BASE` ou outros parâmetros do firmware.

| Controle | Significado |
| --- | --- |
| Distância entre rodas | Separação entre os pontos de contato das rodas |
| Sensores à frente do eixo | Distância longitudinal do eixo até a fileira de sensores |
| Espaçamento dos sensores | Distância entre sensores vizinhos |
| Velocidade com PWM 255 | Velocidade de cada roda com PWM máximo |
| Resposta do motor | Constante de tempo da aceleração/desaceleração mecânica |
| PWM mínimo para mover | Zona morta que aproxima atrito e dificuldade de partida |
| Força do motor direito | Multiplicador para simular motores desiguais |
| Limiar do preto | Limite de intensidade para reconhecer a faixa |
| Rodas suspensas | Executa os motores e o firmware sem deslocar o chassi |

Distâncias e velocidades são expressas em **pixels da imagem**. Para uma
conversão física, meça uma distância conhecida na pista:

```text
escala = distância na imagem (px) / distância real (cm)
distância simulada = distância real do robô (cm) × escala
velocidade simulada = velocidade medida (cm/s) × escala
```

O modelo inicial usa distância entre rodas de 16 px, sensores 10 px à frente,
espaçamento de 3 px, velocidade máxima de 230 px/s e resposta de 35 ms.
A zona morta começa em **0**, uma condição idealizada; aumente-a para representar
o PWM mínimo medido no seu conjunto motor/L298N.

### Controle do tracejado

Selecione **Trecho tracejado** e execute com os parâmetros padrão, incluindo
espaçamento de **3 px**. O firmware reconhece um branco curto após uma saída
central e passa a usar controle suave nos traços seguintes:

- `DASH`: velocidade constante e ganhos `DASH_KP` / `DASH_KD` reduzidos.
- `DASH GAP`: PWM igual nos dois lados, além dos trims, durante o espaço branco.
  Não prolonga uma correção baseada numa leitura antiga.
- `DASH_GAP_MS = 260`: tolerância de branco enquanto estiver nesse modo.
- `DASH_LINE_MS = 220`: tempo de linha contínua para retomar o PD normal.

A primeira leitura do próximo traço pode vir de um sensor externo quando o
robô chega inclinado; ela não cancela, sozinha, a identificação do tracejado.
O reconhecimento depende somente da sequência dos sensores, sem coordenadas
da imagem. `LOST_MS` continua limitando a perda contínua da linha.

A física é diferencial 2D com resposta gradual dos motores. Ela não modela
escorregamento de pneus, inércia completa do chassi, tensão da bateria, reflexos,
inclinação do piso ou ruído óptico. Completar uma volta aqui ajuda a avaliar a
lógica, mas não substitui a calibração no robô.

**Pausar** congela relógio e movimento, sem enviar comando ao Uno.
**Parar** envia `x`, avança brevemente o modelo para processar a parada e
desacelerar, então pausa. A remoção do PWM não equivale a uma parada mecânica
instantânea no modelo.

## 6. Alterar o código e atualizar a simulação

Arquivo principal:

```text
SeguidorLinha2026/SeguidorLinhaFinal/SeguidorLinhaFinal.ino
```

O navegador executa o **último `.hex` compilado**. Editar apenas o `.ino` não muda
o programa que está rodando. A página verifica se o fonte atual difere da cópia
compilada e mostra um aviso quando é necessário recompilar.

### Opção A — script PowerShell

No terminal, dentro desta pasta:

```powershell
.\scripts\compilar.ps1
```

O script procura o Arduino CLI no PATH e, nesta instalação, também no cache de
ferramentas utilizado para preparar o projeto. Se precisar informar outro CLI:

```powershell
.\scripts\compilar.ps1 -ArduinoCli "C:\Ferramentas\arduino-cli.exe"
```

Para um arquivo de configuração específico:

```powershell
.\scripts\compilar.ps1 `
  -ArduinoCli "C:\Ferramentas\arduino-cli.exe" `
  -ConfigFile "C:\Ferramentas\arduino-cli.yaml"
```

Se ainda não tiver o compilador, instale o [Arduino CLI](https://arduino.github.io/arduino-cli/latest/installation/)
e a plataforma AVR:

```powershell
arduino-cli core update-index
arduino-cli core install arduino:avr
```

O script:

1. Copia o `.ino` para uma pasta temporária `SeguidorLinha`, com o nome exigido pela IDE.
2. Compila para `arduino:avr:uno`.
3. Publica o `.hex`, a cópia exata do fonte compilado e os metadados.
4. Remove a pasta temporária de compilação.

Recarregue a página após compilar. O painel **Firmware carregado** informa a data,
o SHA-256 do fonte e permite consultar o código correspondente ao binário.
Se a compilação falhar, o binário publicado anteriormente é preservado.

### Opção B — IDE Arduino

1. Abra o `.ino`; aceite criar a pasta `SeguidorLinha` se a IDE solicitar.
2. Selecione **Arduino Uno**.
3. Use **Sketch → Exportar binário compilado**.
4. No simulador, clique em **Importar .hex** e escolha o arquivo `.hex` sem bootloader.

A importação ocorre apenas no navegador e reinicia o Arduino virtual. Não
sobrescreve o firmware publicado no servidor. **Restaurar firmware** volta ao
binário incluído na página. Um `.hex` não contém o fonte legível correspondente.

## 7. Estados e comandos

| Comando | Ação |
| --- | --- |
| `s` | Para motores e mostra sensores |
| `m` | Testa roda esquerda, pausa, testa direita e termina |
| `r` | Reinicia o controle e começa a seguir a linha |
| `x` | Remove o PWM dos motores |

No teste `m`, marque **Rodas suspensas** se quiser testar somente as saídas.
Os atalhos funcionam quando o foco não está em um campo ou botão.

| Estado | Interpretação |
| --- | --- |
| `TRACK` | Seguindo linha com PD |
| `CURVE` | Linha próxima da lateral; curva forte |
| `GAP` | Branco curto, avançando antes de buscar |
| `DASH` | Tracejado reconhecido; correções suaves sobre os traços |
| `DASH GAP` | Travessia de branco no tracejado com PWM equilibrado |
| `SEARCH` | Giro para procurar a linha |
| `SEARCH FWD` | Busca para frente, sem evidência de um lado |
| `CROSS` | Leitura ambígua; mantendo rumo de entrada |
| `LOST SEARCH` | Sem linha há mais de `LOST_MS`: gira procurando, sem parar |
| `STOP` | Parado |

O monitor mantém um buffer limitado. **Baixar log** exporta as últimas linhas
mostradas e os parâmetros físicos, não um histórico ilimitado.
Não há reconhecimento dos números verdes, contagem de voltas ou parada de chegada.

## 8. Transferir para o robô

Veja [AJUSTES.md](SeguidorLinha%202026/AJUSTES.md) para o procedimento completo.

Resumo:

1. Confirme sensores da esquerda para a direita e polaridade `BLACK` com `s`.
2. Verifique os motores com `m`, usando as rodas suspensas.
3. Confira jumpers ENA/ENB e GND comum no L298N.
4. Comece com os ganhos e velocidades conservadores do código.
5. Teste curvas, cruzamentos e tracejado, alterando um parâmetro por vez.

## 9. Arquivos do projeto

```text
index.html                         Interface servida pelo Nginx
pista.png                          Imagem original da pista
GUIA.md                            Este guia
SeguidorLinha 2026/
  SeguidorLinha.ino                Firmware editável
  AJUSTES.md                        Calibração do robô
scripts/
  compilar.ps1                      Compilação/publicação local
simulador/
  app.js                           Interface, imagem e controles
  style.css                        Layout responsivo
  engine.js                        Uno emulado, sensores e física
  worker.js                        Execução em segundo plano
  firmware/
    SeguidorLinha.hex              Programa executado
    SeguidorLinha.ino              Fonte daquela compilação
    build.json                     Placa, data e hash do fonte
  vendor/
    avr8js.js                      Emulador local, versão 0.21.1
    LICENSE-avr8js                 Licença MIT
  tests/
    engine.test.js                 Testes automatizados do motor de simulação
```

O AVR8js está incluído localmente, sem CDN, com sua licença original.
Página do projeto: https://github.com/wokwi/avr8js

### Verificação automatizada

Com Node.js instalado, a partir desta pasta:

```powershell
node --test simulador/tests/engine.test.js
```

Esses testes executam o firmware publicado em cenários de sensores e verificam
saídas, parada, comandos, polaridade e importação HEX. Também leem a própria
`pista.png` para testar a travessia do tracejado com sensores e física em malha
fechada, incluindo o retorno à curva contínua e uma volta completa a partir da
largada. Na configuração padrão, a regressão da volta retornou à largada em
**49,92 segundos simulados**. Não simulam a aderência do robô real.

## 10. Problemas comuns

| Problema | O que verificar |
| --- | --- |
| Página não abre | Nginx em execução, porta 3000 e URL completa |
| HTTP 403 | Permissão de acesso do seu IP na configuração existente do Nginx |
| Botões ficam desabilitados | Mensagem de erro no topo; abra por HTTP e confira os arquivos do firmware |
| Não encontra a linha e fica girando | Sensores sobre a linha, orientação, polaridade e potenciômetros |
| Fica muito tempo em `CROSS` | Espaçamento pequeno demais, polaridade invertida ou sensores todos no preto |
| Sai nas curvas | Geometria, velocidade, ganhos e PWM mínimo do modelo |
| Falha no tracejado | Confira se o firmware está atualizado e observe `DASH`; ajuste ganhos suaves, geometria e `DASH_GAP_MS` |
| Alterei `.ino`, mas nada mudou | Recompile e recarregue; confira o fonte no painel |
| Movimento fica lento | Veja o ritmo efetivo; reduza o ritmo solicitado/feche outras abas pesadas |
| Teste de motores desloca o robô | Ative **Rodas suspensas** |
