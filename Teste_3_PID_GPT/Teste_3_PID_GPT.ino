// ==========================================
// ROBÔ SEGUIDOR DE LINHA COM PID (4 SENSORES)
// ==========================================

// --- Sensores ---
#define S1 A0  // Mais à esquerda
#define S2 A1  // Centro-esquerda
#define S3 A2  // Centro-direita
#define S4 A3  // Mais à direita

// --- Ponte H ---
#define ENA 11
#define IN1 9
#define IN2 10
#define ENB 3
#define IN3 8
#define IN4 7

// --- Parâmetros PID ---
float Kp = 25.0;   // proporcional
float Ki = 0.0;    // integral (pode começar com 0)
float Kd = 15.0;   // derivativo

// --- Variáveis PID ---
float erro = 0, erroAnterior = 0;
float P = 0, I = 0, D = 0;
float PID = 0;

// --- Velocidades ---
int baseSpeed = 120;   // velocidade base
int maxSpeed = 200;    // velocidade máxima permitida

void setup() {
  //Serial.begin(9600);
  pinMode(S1, INPUT);
  pinMode(S2, INPUT);
  pinMode(S3, INPUT);
  pinMode(S4, INPUT);

  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
}

void loop() {
  // Leitura dos sensores (1 = preto, 0 = branco)
  int s1 = digitalRead(S1);
  int s2 = digitalRead(S2);
  int s3 = digitalRead(S3);
  int s4 = digitalRead(S4);

  // --- Cálculo do erro ---
  int soma = s1 + s2 + s3 + s4;
  if (soma == 0) {
    // Linha perdida → mantém o último erro
    if (erro > 0) erro = 4;
    else if (erro < 0) erro = -4;
  } else {
    erro = ((-3 * s1) + (-1 * s2) + (1 * s3) + (3 * s4)) / soma;
  }

  // --- Controle PID ---
  P = erro;
  I += erro;
  D = erro - erroAnterior;
  PID = (Kp * P) + (Ki * I) + (Kd * D);
  erroAnterior = erro;

  // --- Ajuste das velocidades ---
  int velocidadeEsq = baseSpeed + PID;
  int velocidadeDir = baseSpeed - PID;

  // Limita a velocidade dentro dos valores aceitáveis
  velocidadeEsq = constrain(velocidadeEsq, 0, maxSpeed);
  velocidadeDir = constrain(velocidadeDir, 0, maxSpeed);

  // --- Movimento ---
  frente(velocidadeEsq, velocidadeDir);

  delay(10);
}

// ===============================
// FUNÇÕES DE MOVIMENTO
// ===============================

void frente(int velEsq, int velDir) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, velEsq);
  analogWrite(ENB, velDir);
}

void pararMotores() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, 0);
  analogWrite(ENB, 0);
}
