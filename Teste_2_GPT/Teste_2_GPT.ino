// ==========================================
// ROBÔ SEGUIDOR DE LINHA - 4 SENSORES
// Versão simples e comentada (sem PID)
// ==========================================

// --- Sensores ---
// A0 - Mais à esquerda
// A1 - Esquerda-central
// A2 - Direita-central
// A3 - Mais à direita

// --- Ponte H ---
//  11 - ENA (velocidade motor esquerdo)
//  9  - IN1
//  10 - IN2
//  8  - IN3
//  7  - IN4
//  6  - ENB (velocidade motor direito) - outro robô é 3

// ----- Definições dos pinos -----
#define S1 A0  // Sensor mais à esquerda
#define S2 A1  // Sensor centro-esquerda
#define S3 A2  // Sensor centro-direita
#define S4 A3  // Sensor mais à direita

#define ENA 11
#define IN1 9
#define IN2 10
#define ENB 3 //6 // - outro robô é 3
#define IN3 8
#define IN4 7

// ----- Configuração de velocidade -----
int baseSpeed = 120;   // velocidade normal
int turnSpeed = 80;   // reduzida para curvas
int ultimaDirecao = 0; // -1 = esquerda, 1 = direita, 0 = centro
int cP = 0; // contador de perda adiciona delay para compensar os gaps

void setup() {
  //Serial.begin(9600);

  // Sensores como entrada
  pinMode(S1, INPUT);
  pinMode(S2, INPUT);
  pinMode(S3, INPUT);
  pinMode(S4, INPUT);

  // Pinos dos motores
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  pararMotores();
}

void loop() {
  // Leitura dos sensores (1 = preto, 0 = branco)
  int s1 = digitalRead(S1);
  int s2 = digitalRead(S2);
  int s3 = digitalRead(S3);
  int s4 = digitalRead(S4);

  // Mostrar leituras no monitor
  //Serial.print("S1: "); Serial.print(s1);
  //Serial.print("  S2: "); Serial.print(s2);
  //Serial.print("  S3: "); Serial.print(s3);
  //Serial.print("  S4: "); Serial.println(s4);

  // ======== LÓGICA PRINCIPAL ========

  if (s2 == 1 && s3 == 1) {    // Linha centralizada
    frente(baseSpeed, baseSpeed);
    ultimaDirecao = 0;
    cP = 0;
  }
  else if (s1 == 1 && s2 == 0 && s3 == 0 && s4 == 0) {    // Linha mais à esquerda -> curva forte à esquerda
    virarEsquerda(baseSpeed);
    ultimaDirecao = -1;
    cP = 0;
  }
  else if (s4 == 1 && s1 == 0 && s2 == 0 && s3 == 0) {    // Linha mais à direita -> curva forte à direita
    virarDireita(baseSpeed);
    ultimaDirecao = 1;
    cP = 0;
  }
  else if (s2 == 1 && s3 == 0) {    // Leve à esquerda
    frente(turnSpeed, baseSpeed);
    ultimaDirecao = -1;
    cP = 0;
  }
  else if (s3 == 1 && s2 == 0) {    // Leve à direita
    frente(baseSpeed, turnSpeed);
    ultimaDirecao = 1;
    cP = 0;
  }
  else if (s1 == 1 && s2 == 1) {    // Curva à esquerda
    virarEsquerda(turnSpeed);
    ultimaDirecao = -1;
    cP = 0;
  }
  else if (s3 == 1 && s4 == 1) {    // Curva à direita
    virarDireita(turnSpeed);
    ultimaDirecao = 1;
    cP = 0;
  }
  else if (s1 == 1 && s2 == 1 && s3 == 1 && s4 == 1) {    // Cruzamento
    pararMotores();
    cP = 0;
  }
 else if (s1 == 0 && s2 == 0 && s3 == 0 && s4 == 0) {    // linha perdida
     cP++;
    if (cP < 10) {      // tenta seguir reto por um instante antes de reagir
      frente(turnSpeed, turnSpeed);
    } else {
    if (ultimaDirecao == -1) virarEsquerda(turnSpeed);
    else if (ultimaDirecao == 1) virarDireita(turnSpeed);
    else frente(turnSpeed, turnSpeed);
  }
 }
  else {    // Linha perdida
    pararMotores();
  }

  delay(20); // tempo curto para resposta suave
}

// ===============================
// FUNÇÕES DE MOVIMENTO
// ===============================

// Andar para frente
void frente(int velEsq, int velDir) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, velEsq);
  analogWrite(ENB, velDir);
}

// Virar à esquerda
void virarEsquerda(int velocidade) {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, velocidade);
  analogWrite(ENB, velocidade);
}

// Virar à direita
void virarDireita(int velocidade) {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
  analogWrite(ENA, velocidade);
  analogWrite(ENB, velocidade);
}

// Parar motores
void pararMotores() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, 0);
  analogWrite(ENB, 0);
}
