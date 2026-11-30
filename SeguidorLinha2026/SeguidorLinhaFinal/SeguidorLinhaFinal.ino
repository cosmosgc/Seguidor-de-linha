// VERSAO FINAL (robo em uso): liga ja em 'r', ENB no D6 (D3 espelhado) e
// sem parada automatica. O SeguidorLinha.ino e a versao original de referencia.
// Arduino Uno + YL-70 (saidas DIGITAIS) + 4 sensores + L298N.
// Sensores da ESQUERDA para a DIREITA, olhando no sentido de marcha.
// Monitor serial: 115200 baud. s=sensores m=motores r=correr x=parar.
#include <Arduino.h>
#include <stdio.h>

const byte sensorPins[] = {A0, A1, A2, A3};
// Nesta montagem o enable direito esta no D6 (confirmado com o teste de pinos).
// D3 recebe o mesmo PWM por seguranca, caso o fio volte para o pino original.
const byte ENA = 11, IN1 = 9, IN2 = 10, ENB = 6, IN3 = 8, IN4 = 7;
const byte ENB_MIRROR = 3;
const byte BLACK = HIGH; // Em 's': black=1 deve significar sensor sobre preto.
const bool invertLeft = false, invertRight = false;
const bool swapMotors = false;
const float weights[] = {-3, -1, 1, 3};

// Valores iniciais conservadores: ajustar no robo com a bateria de uso.
const float KP = 30.0f, KD = 0.16f; // PD; derivada em unidades/segundo.
const float DERIVATIVE_TAU = 0.025f; // Filtro da derivada, em segundos.
const int BASE = 125, MAX_PWM = 180, CURVE_MIN = 80;
const int REVERSE_MAX = 65; // Pequena re na roda interna; 0 desativa.
const int GAP_PWM = 95, CROSS_PWM = 95, SEARCH_PWM = 100;
const int CORNER_PWM = 105; // Giro no lugar depois de perder a linha pela lateral.
const unsigned long CORNER_MAX_MS = 550; // Limite para devolver o controle a busca.
const byte CORNER_CENTER_SAMPLES = 3;
const int TRIM_LEFT = 0, TRIM_RIGHT = 0; // Positivo aumenta a magnitude.
const int ACCEL_STEP = 4, DECEL_STEP = 12; // PWM por ciclo de 5 ms.
const unsigned long PERIOD = 5, PRINT_MS = 100;
const unsigned long START_DELAY_MS = 2000; // LED piscando antes de sair andando.
const unsigned long GAP_MS = 180; // Tolerancia ao branco no trecho tracejado.
const unsigned long EDGE_GAP_MS = 35; // Linha saiu pela borda: buscar mais cedo.
const unsigned long DASH_GAP_MS = 260, DASH_LINE_MS = 220;
const float DASH_KP = 10.0f, DASH_KD = 0.08f;
const unsigned long LOST_MS = 1000;
const unsigned long CROSS_MIN_MS = 35, CROSS_MAX_MS = 450;
const byte FILTER_SAMPLES = 2, CROSS_EXIT_SAMPLES = 3;

char mode = 'r'; // Liga ja seguindo a linha (sem precisar do monitor serial).
unsigned long tick = 0, lastPrint = 0, lostAt = 0, crossAt = 0, testAt = 0;
unsigned long lineAt = 0;
unsigned long cornerAt = 0;
int edgeSide = 0, cornerSide = 0;
byte cornerCenterCount = 0;
byte dashHits = 0;
bool dashed = false;
bool lost = false, crossing = false, seen = false, pdReady = false;
bool filterReady = false;
byte mask = 0, rawMask = 0, count = 0, crossExitCount = 0;
byte changeCount[4] = {0, 0, 0, 0};
float position = 0, lastError = 0, derivative = 0;
int lastSide = 0, crossCorrection = 0, leftPWM = 0, rightPWM = 0;
int channelA = 0, channelB = 0;
const char* state = "STOP";

// Nao desliga o PWM em toda atualizacao, apenas ao mudar de sentido.
void motor(byte en, byte a, byte b, int pwm, bool invert, int &previous) {
  pwm = constrain(pwm, -MAX_PWM, MAX_PWM);
  if (invert) pwm = -pwm;
  if (pwm == previous) return;
  if ((pwm > 0) != (previous > 0) || (pwm < 0) != (previous < 0)) {
    analogWrite(en, 0);
    digitalWrite(a, pwm > 0 ? HIGH : LOW);
    digitalWrite(b, pwm < 0 ? HIGH : LOW);
  }
  analogWrite(en, abs(pwm));
  previous = pwm;
}

void writeMotors() {
  motor(ENA, IN1, IN2, swapMotors ? rightPWM : leftPWM,
        swapMotors ? invertRight : invertLeft, channelA);
  motor(ENB, IN3, IN4, swapMotors ? leftPWM : rightPWM,
        swapMotors ? invertLeft : invertRight, channelB);
  // Espelho do PWM direito no D3 (pino alternativo do enable direito).
  analogWrite(ENB_MIRROR, abs(swapMotors ? leftPWM : rightPWM));
}

int trimmed(int pwm, int trim) {
  if (pwm == 0) return 0;
  int magnitude = constrain(abs(pwm) + trim, 0, MAX_PWM);
  return pwm > 0 ? magnitude : -magnitude;
}

int ramp(int current, int target) {
  // Passa por zero por pelo menos um ciclo antes de inverter a roda.
  if ((current > 0 && target < 0) || (current < 0 && target > 0)) target = 0;
  int step = abs(target) > abs(current) ? ACCEL_STEP : DECEL_STEP;
  return current + constrain(target - current, -step, step);
}

void drive(int left, int right) {
  leftPWM = ramp(leftPWM, trimmed(left, TRIM_LEFT));
  rightPWM = ramp(rightPWM, trimmed(right, TRIM_RIGHT));
  writeMotors();
}

void stop() {
  // Parada ignora a rampa.
  leftPWM = rightPWM = 0;
  writeMotors();
}

void resetControl() {
  lost = crossing = seen = pdReady = false;
  lastError = derivative = 0;
  lastSide = crossCorrection = 0;
  crossExitCount = 0;
  edgeSide = cornerSide = 0;
  cornerCenterCount = 0;
  dashHits = 0;
  dashed = false;
  lineAt = 0;
  filterReady = false;
}

void readSensors() {
  rawMask = 0;
  byte blackNow = 0;
  for (byte i = 0; i < 4; i++) {
    int value = digitalRead(sensorPins[i]);
    if (value == HIGH) rawMask |= (1 << i);
    if (value == BLACK) blackNow |= (1 << i);
  }
  if (!filterReady) {
    mask = blackNow;
    for (byte i = 0; i < 4; i++) changeCount[i] = 0;
    filterReady = true;
  } else {
    // Exige duas leituras consecutivas para aceitar cada mudanca.
    for (byte i = 0; i < 4; i++) {
      byte bit = (1 << i);
      if ((blackNow & bit) == (mask & bit)) changeCount[i] = 0;
      else if (++changeCount[i] >= FILTER_SAMPLES) {
        mask ^= bit;
        changeCount[i] = 0;
      }
    }
  }
  count = 0;
  float sum = 0;
  for (byte i = 0; i < 4; i++) {
    if (mask & (1 << i)) {
      count++;
      sum += weights[i];
    }
  }
  position = count ? sum / count : 0;
}

bool ambiguous(byte bits) {
  // Numeros usam bit 0 = esquerda. Telemetria imprime esquerda -> direita.
  // 1110 e 0111 (tres adjacentes) ainda permitem corrigir uma curva.
  // Todos ativos ou grupos separados: manter o rumo pelo cruzamento.
  return bits == 15 || bits == 5 || bits == 9 || bits == 10 ||
         bits == 11 || bits == 13;
}

// Sem parada automatica: o robo nunca desiste, apenas continua procurando.

void followGap(unsigned long now) {
  pdReady = false;
  if (!lost) {
    lost = true;
    lostAt = now;
  }
  unsigned long age = now - lostAt;
  if (!seen || age >= LOST_MS) {
    // Sem linha ha mais de LOST_MS: gira procurando, sem parar de vez.
    // Sem lado conhecido, alterna o sentido do giro a cada 600 ms.
    int side = lastSide != 0 ? lastSide : ((now / 600) & 1 ? 1 : -1);
    state = "LOST SEARCH";
    drive(side * SEARCH_PWM, -side * SEARCH_PWM);
    return;
  }
  // Saida central sugere tracejado; saida lateral sugere curva perdida.
  unsigned long bridge = dashed ? DASH_GAP_MS :
    (abs(lastError) >= 2.0f ? EDGE_GAP_MS : GAP_MS);
  if (age < bridge) {
    // No branco nao existe medida para sustentar uma curva. Um erro de
    // quantizacao (apenas um sensor central ativo) nao pode virar um arco
    // durante todo o intervalo entre tracos.
    int correction = !dashed && abs(lastError) >= 2.0f ?
      constrain((int)(KP * lastError * 0.35f), -30, 30) : 0;
    state = dashed ? "DASH GAP" : "GAP";
    drive(GAP_PWM + correction, GAP_PWM - correction);
  } else if (lastSide != 0) {
    state = "SEARCH";
    drive(lastSide * SEARCH_PWM, -lastSide * SEARCH_PWM);
  } else {
    // Sem evidencia de lado, nao inventar uma direcao de giro.
    state = "SEARCH FWD";
    drive(CURVE_MIN, CURVE_MIN);
  }
}

void followLine(unsigned long now, float dt) {
  bool isAmbiguous = ambiguous(mask);
  // So confirma o cotovelo quando a ultima leitura valida tinha um unico
  // extremo ativo (com ou sem sensores centrais) e em seguida veio branco.
  if (edgeSide && count == 0) {
    cornerSide = edgeSide;
    edgeSide = 0;
    cornerAt = now;
    cornerCenterCount = 0;
    lastSide = cornerSide;
    lost = true;
    lostAt = now;
    pdReady = false;
  }
  if (cornerSide) {
    // Uma borda fugaz durante o giro ainda nao indica alinhamento.
    bool centered = mask == 2 || mask == 4 || mask == 6;
    cornerCenterCount = centered ? cornerCenterCount + 1 : 0;
    if (cornerCenterCount < CORNER_CENTER_SAMPLES && now - cornerAt < CORNER_MAX_MS) {
      state = cornerSide > 0 ? "TURN R" : "TURN L";
      drive(cornerSide * CORNER_PWM, -cornerSide * CORNER_PWM);
      return;
    }
    cornerSide = 0;
    if (cornerCenterCount >= CORNER_CENTER_SAMPLES) stop(); // Corta o giro antes de acelerar na reta.
    if (count) {
      lost = false; // O branco do giro nao deve armar o modo tracejado.
      lineAt = now;
    }
  }
  if (crossing) {
    // Cruzamento longo nao interrompe a corrida: segue reto ate sair.
    // Passado CROSS_MAX_MS, reavalia a cada ciclo em vez de parar.
    if (now - crossAt >= CROSS_MAX_MS) crossing = false;
    // Ignora bordas transitorias do cruzamento; sai com linha estavel.
    if (now - crossAt >= CROSS_MIN_MS && !isAmbiguous) {
      if (count == 0 || ++crossExitCount >= CROSS_EXIT_SAMPLES) crossing = false;
    } else {
      crossExitCount = 0;
    }
    if (crossing) {
      state = "CROSS";
      drive(CROSS_PWM + crossCorrection, CROSS_PWM - crossCorrection);
      return;
    }
  }
  if (isAmbiguous) {
    edgeSide = 0;
    dashed = false;
    dashHits = 0;
    crossing = true;
    lost = false;
    pdReady = false;
    crossAt = now;
    crossExitCount = 0;
    // Pequena correcao congelada na entrada, sem perseguir o ramo lateral.
    crossCorrection = constrain((int)(KP * lastError * 0.2f), -15, 15);
    state = "CROSS";
    drive(CROSS_PWM + crossCorrection, CROSS_PWM - crossCorrection);
    return;
  }
  if (count == 0) {
    followGap(now);
    return;
  }

  float error = position;
  if (lost) {
    unsigned long gap = now - lostAt;
    // O primeiro branco curto apos uma saida central ja pede controle suave.
    // Ao entrar inclinado num traco, o PRIMEIRO sensor pode ser um externo:
    // nao confundir essa borda frontal com uma curva lateral da pista.
    if (gap >= 40 && gap <= DASH_GAP_MS && (abs(lastError) <= 1.0f || dashHits > 0)) {
      if (dashHits < 2) dashHits++;
      dashed = true;
    } else if (!dashed) dashHits = 0;
    lineAt = now;
  } else if (!seen) lineAt = now;
  if (now - lineAt >= DASH_LINE_MS) {
    dashed = false;
    dashHits = 0;
  }
  // bit 0 = esquerda; padroes ambiguos ja foram tratados acima.
  edgeSide = 0;
  if (!dashed) {
    if (mask & 1) edgeSide = -1;
    else if (mask & 8) edgeSide = 1;
  }
  // Evita pico de derivada ao reencontrar a linha ou sair de cruzamento.
  if (!pdReady || dt > 0.05f) {
    lastError = error;
    derivative = 0;
  }
  float alpha = dt / (DERIVATIVE_TAU + dt);
  derivative += alpha * ((error - lastError) / dt - derivative);
  lost = false;
  seen = pdReady = true;
  if (error > 0.25f) lastSide = 1;
  else if (error < -0.25f) lastSide = -1;

  // Reduz velocidade pela posicao E pela rapidez da mudanca da linha.
  int slowdown = (int)(14.0f * abs(error) + min(20.0f, 0.10f * abs(derivative)));
  int base = dashed ? GAP_PWM : max(CURVE_MIN, BASE - slowdown);
  float correction = dashed ?
    constrain(DASH_KP * error + DASH_KD * derivative, -35.0f, 35.0f) :
    constrain(KP * error + KD * derivative, -150.0f, 150.0f);
  // So permite re quando a linha esta realmente perto de uma borda.
  int minimum = abs(error) >= 2.0f ? -REVERSE_MAX : 0;
  int left = constrain((int)(base + correction), minimum, MAX_PWM);
  int right = constrain((int)(base - correction), minimum, MAX_PWM);
  drive(left, right);
  lastError = error;
  state = dashed ? "DASH" : (abs(error) >= 2.0f ? "CURVE" : "TRACK");
}

void printStatus(unsigned long now) {
  if (now - lastPrint < PRINT_MS) return;
  lastPrint = now;
  char raw[5], black[5], line[64];
  for (byte i = 0; i < 4; i++) {
    raw[i] = '0' + ((rawMask >> i) & 1);
    black[i] = '0' + ((mask >> i) & 1);
  }
  raw[4] = black[4] = '\0';
  int length = snprintf(line, sizeof(line), "raw=%s black=%s %c %s L=%d R=%d\n",
                        raw, black, mode, state, leftPWM, rightPWM);
  // Se o buffer serial estiver cheio, pula o log sem atrasar o controle.
  if (length > 0 && length < (int)sizeof(line) && Serial.availableForWrite() >= length) {
    Serial.write((const uint8_t*)line, length);
  }
}

void setup() {
  for (byte i = 0; i < 4; i++) pinMode(sensorPins[i], INPUT);
  const byte pins[] = {ENA, IN1, IN2, ENB, ENB_MIRROR, IN3, IN4};
  for (byte i = 0; i < 7; i++) {
    pinMode(pins[i], OUTPUT);
    digitalWrite(pins[i], LOW);
  }
  stop();
  Serial.begin(115200);
  Serial.println(F("s=sensores m=motores r=correr x=parar"));
  // Sinaliza a partida: LED piscando por START_DELAY_MS para posicionar o robo.
  pinMode(LED_BUILTIN, OUTPUT);
  unsigned long start = millis();
  while (millis() - start < START_DELAY_MS) {
    digitalWrite(LED_BUILTIN, (millis() / 100) & 1);
  }
  digitalWrite(LED_BUILTIN, LOW);
  tick = millis();
}

void loop() {
  // Limita bytes por passagem para um fluxo serial nao monopolizar o loop.
  for (byte n = 0; n < 16 && Serial.available(); n++) {
    char c = Serial.read();
    if (c == 's' || c == 'm' || c == 'r' || c == 'x') {
      stop();
      resetControl();
      mode = c;
      state = "STOP";
      testAt = millis();
    }
  }
  unsigned long now = millis();
  unsigned long elapsed = now - tick;
  if (elapsed < PERIOD) return;
  tick = now;
  readSensors();

  if (mode == 'm') {
    unsigned long age = now - testAt;
    if (age < 1000) {
      state = "TEST LEFT";
      drive(110, 0);
    } else if (age < 1500) {
      state = "PAUSE";
      stop();
    } else if (age < 2500) {
      state = "TEST RIGHT";
      drive(0, 110);
    } else {
      mode = 's';
      state = "STOP";
      stop();
    }
  } else if (mode == 'r') {
    followLine(now, elapsed * 0.001f);
  } else {
    stop(); // Preserva no log o motivo de uma parada automatica.
  }
  printStatus(now);
}
