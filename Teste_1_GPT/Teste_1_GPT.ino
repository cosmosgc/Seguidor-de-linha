// ==========================================
// ROBÔ SEGUIDOR DE LINHA - 4 SENSORES (PID)
// ==========================================

// ----- Sensores -----
#define S1 A0  // Mais à esquerda
#define S2 A1  // Esquerda-central
#define S3 A2  // Direita-central
#define S4 A3  // Mais à direita

// ----- Ponte H -----
#define ENA 11
#define IN1 9
#define IN2 10

#define ENB 6 //Um Robô é 3, outro é 6
#define IN3 8
#define IN4 7

// ----- Velocidade base -----
int baseSpeed = 150; // Velocidade média

// ----- PID -----
float Kp = 30.0; // Proporcional
float Ki = 0.0;  // Integral (não usado neste exemplo simples)
float Kd = 15.0; // Derivativo

int lastError = 0;
int integral = 0;

void setup() {
  Serial.begin(9600);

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

  pararMotores();
}

void loop() {
  // Leitura dos sensores (0 = preto, 1 = branco)
  int s1 = digitalRead(S1);
  int s2 = digitalRead(S2);
  int s3 = digitalRead(S3);
  int s4 = digitalRead(S4);

  // Mostrar no monitor serial
  Serial.print("S1: "); Serial.print(s1);
  Serial.print(" S2: "); Serial.print(s2);
  Serial.print(" S3: "); Serial.print(s3);
  Serial.print(" S4: "); Serial.println(s4);

  // ================================
  // CALCULO DO ERRO
  // ================================
  int pos = 0;
  int somaSensores = 0;

  if (s1 == 0) { pos += -3; somaSensores++; }
  if (s2 == 0) { pos += -1; somaSensores++; }
  if (s3 == 0) { pos += 1;  somaSensores++; }
  if (s4 == 0) { pos += 3;  somaSensores++; }

  int error = 0;
  if (somaSensores != 0) {
    error = pos / somaSensores; // erro médio
  }

  // ================================
  // PID simples
  // ================================
  integral += error;
  int derivative = error - lastError;
  lastError = error;

  int adjust = Kp * error + Ki * integral + Kd * derivative;

  int leftSpeed = baseSpeed + adjust;
  int rightSpeed = baseSpeed - adjust;

  // Limitar velocidades entre 0 e 255
  leftSpeed = constrain(leftSpeed, 0, 255);
  rightSpeed = constrain(rightSpeed, 0, 255);

  // ================================
  // Mover motores
  // ================================
  if (somaSensores == 0) {
    // Linha perdida
    pararMotores();
  } else {
    frente(leftSpeed, rightSpeed);
  }

  delay(5);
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
