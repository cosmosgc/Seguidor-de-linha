# Seguidor de Linha Lab

Simulador interativo de robô seguidor de linha para Arduino Uno. Execute o firmware AVR compilado em um ATmega328P virtual, observe sensores e telemetria, e ajuste a mecânica do robô em uma pista real capturada em imagem.

## Recursos

- Emulação do firmware compilado para Arduino Uno com AVR8js, executada em Web Worker.
- Quatro sensores digitais com leituras ligadas à imagem da pista.
- Modelo diferencial 2D de duas rodas, com parâmetros ajustáveis de geometria e motores.
- Telemetria serial, PWM, estados do firmware e importação de arquivos `.hex`.
- Script PowerShell para recompilar e publicar firmware atualizado.
- Interface estática: sem servidor de aplicação, banco de dados ou dependências externas em tempo de execução.

## Executar

Sirva a pasta pela raiz de um servidor HTTP estático e abra-a no navegador. Por exemplo, com Python:

```powershell
python -m http.server 8000
```

Depois acesse <http://localhost:8000/>. Não abra `index.html` via `file://`: módulos do navegador e carregamento de firmware exigem HTTP.

Para Nginx, basta configurar a raiz para esta pasta e servir `index.html` como índice.

## Uso rápido

1. Aguarde o estado **Pronto**.
2. Escolha uma posição inicial ou clique/arraste na pista para posicionar e orientar o robô.
3. Clique em **Correr** (atalho `R`) e acompanhe sensores, estado, PWM e monitor serial.
4. Ajuste geometria, velocidade e resposta dos motores para aproximar seu robô físico.
5. Use **Pausar**, **Parar** (`X`) ou **Reiniciar** conforme necessário.

O guia completo de operação, mapeamento de pinos, interpretação de sensores e solução de problemas está em [GUIA.md](GUIA.md). Para montagem e calibração física, consulte [SeguidorLinha2026/AJUSTES.md](SeguidorLinha2026/AJUSTES.md).

## Firmware

O fonte editável está em `SeguidorLinha2026/SeguidorLinhaFinal/SeguidorLinhaFinal.ino`; a versão original de referência fica em `SeguidorLinha2026/SeguidorLinha/SeguidorLinha.ino`. O navegador executa o `.hex` incluído em `simulador/firmware/`. Para recompilar em Windows, instale Arduino CLI e a plataforma AVR e rode:

```powershell
arduino-cli core update-index
arduino-cli core install arduino:avr
.\scripts\compilar.ps1
```

O firmware usa quatro sensores em A0–A3; motores L298N: PWM esquerdo D11, direção D9/D10, PWM direito D6 (D3 espelhado), direção D8/D7; serial 115200 baud. Consulte o guia antes de alterar o mapeamento.

## Testes

Com Node.js instalado:

```powershell
node --test simulador/tests/engine.test.js
```

## Estrutura

- `index.html`: entrada da aplicação.
- `simulador/`: interface, emulação, física, firmware e testes.
- `pista.png`: imagem usada como superfície de leitura dos sensores.
- `SeguidorLinha2026/`: firmware e documentação de ajustes do robô.
- `scripts/compilar.ps1`: compilação e publicação do firmware local.
- `GUIA.md`: documentação detalhada do simulador.
- `Teste_*_GPT/`: sketches experimentais anteriores.

## Limitações

A CPU executa o firmware compilado; a física dos motores e do chassi é aproximada. O modelo não reproduz aderência, dinâmica completa, tensão real, reflexos ou ruído óptico. Uma simulação bem-sucedida ajuda a avaliar a lógica, mas não substitui calibração e testes no robô físico.

## Créditos

O emulador AVR8js está incluído localmente sob sua licença MIT, disponível em `simulador/vendor/LICENSE-avr8js`. Projeto original: <https://github.com/wokwi/avr8js>.
