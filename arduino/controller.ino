// MPU6050 logic from : https://github.com/jrowberg/i2cdevlib/blob/master/Arduino/MPU6050/examples/MPU6050_DMP6/MPU6050_DMP6.ino

#include "I2Cdev.h"

#include "MPU6050_6Axis_MotionApps20.h"

#if I2CDEV_IMPLEMENTATION == I2CDEV_ARDUINO_WIRE
    #include "Wire.h"
#endif

MPU6050 mpu;

#define INTERRUPT_PIN 2
#define BUTTON_PIN 3 // callibration button
#define LED_PIN 13
bool blinkState = false;
bool lastButtonState = HIGH;
bool baseButtonState = HIGH;

// MPU control/status vars
bool dmpReady = false;  // set true if DMP init was successful
uint8_t mpuIntStatus;   // holds actual interrupt status byte from MPU
uint8_t devStatus;      // return status after each device operation (0 = success, !0 = error)
uint16_t packetSize;    // expected DMP packet size (default is 42 bytes)
uint8_t fifoBuffer[64]; // FIFO storage buffer

// orientation/motion vars
Quaternion q;           // [w, x, y, z]         quaternion container
VectorFloat gravity;    // [x, y, z]            gravity vector
float euler[3];         // [psi, theta, phi]    Euler angle container
float ypr[3];           // [yaw, pitch, roll]   yaw/pitch/roll container and gravity vector


// axis
const long BAUD_RATE = 115200;
const char* CONTROLLER_NAME = "gyro-dynamo";
const unsigned long TICK_INTERVAL = 1000;

String incomingLine;
unsigned long lastTick = 0;

/**
 * Protocol
 */
void sendReady() {
  Serial.print("type:ready__controller:");
  Serial.println(CONTROLLER_NAME);
}

void sendTick() {
  Serial.println("type:alternative__event:tick");
}

/**
 * Serial input
 */
void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      incomingLine.trim();
      if (incomingLine == "type:ping") sendReady();
      incomingLine = "";
    } else {
      incomingLine += c;
    }
  }
}

/**
 * Lifecycle
 */
void setupSerial() {
  Serial.begin(BAUD_RATE);
  // Wait for the host to open the port.
  while (!Serial && millis() < 2000) {}
}

volatile bool mpuInterrupt = false;     // indicates whether MPU interrupt pin has gone high
void dmpDataReady() {
    mpuInterrupt = true;
}

void calibrate() {
    Serial.println(F("type:alternative__key:gyro__event:calibrating")); // AXIS
    mpu.setDMPEnabled(false);
    Serial.println(F("type:alternative__key:gyro__event:1")); // AXIS
    mpu.CalibrateAccel(6);
    Serial.println(F("type:alternative__key:gyro__event:2")); // AXIS

    mpu.CalibrateGyro(6);
    Serial.println(F("type:alternative__key:gyro__event:3")); // AXIS

    mpu.PrintActiveOffsets();
    Serial.println(F("type:alternative__key:gyro__event:4")); // AXIS

    mpu.resetFIFO();
    Serial.println(F("type:alternative__key:gyro__event:5")); // AXIS

    mpu.setDMPEnabled(true);
    // Serial.println(F("# calibre"));
    Serial.println(F("type:alternative__key:gyro__event:calibrated")); // AXIS
    // Serial.println(F("type:alternative__key:gyro__event:calibrated")); // AXIS
}

void setup() {
    setupSerial();
    sendReady();
    Serial.flush();

    // join I2C bus (I2Cdev library doesn't do this automatically)
    #if I2CDEV_IMPLEMENTATION == I2CDEV_ARDUINO_WIRE
        Wire.begin();
        Wire.setClock(400000); // 400kHz I2C clock. Comment this line if having compilation difficulties
    #elif I2CDEV_IMPLEMENTATION == I2CDEV_BUILTIN_FASTWIRE
        Fastwire::setup(400, true);
    #endif

    // NOTE: 8MHz or slower host processors, like the Teensy @ 3.3V or Arduino
    // Pro Mini running at 3.3V, cannot handle this baud rate reliably due to
    // the baud timing being too misaligned with processor ticks. You must use
    // 38400 or slower in these cases, or use some kind of external separate
    // crystal solution for the UART timer.

    // initialize device
    Serial.println(F("Initializing I2C devices..."));
    mpu.initialize();
    pinMode(INTERRUPT_PIN, INPUT);

    // verify connection
    Serial.println(F("Testing device connections..."));
    Serial.println(mpu.testConnection() ? F("MPU6050 connection successful") : F("MPU6050 connection failed"));

    pinMode(BUTTON_PIN, INPUT_PULLUP);
    baseButtonState = digitalRead(BUTTON_PIN);
    lastButtonState = baseButtonState;

    // dynamo
    pinMode(A0, INPUT);

    // load and configure the DMP
    Serial.println(F("Initializing DMP..."));
    devStatus = mpu.dmpInitialize();

    // supply your own gyro offsets here, scaled for min sensitivity
    mpu.setXGyroOffset(220);
    mpu.setYGyroOffset(76);
    mpu.setZGyroOffset(-85);
    mpu.setZAccelOffset(1788); // 1688 factory default for my test chip

    // make sure it worked (returns 0 if so)
    if (devStatus == 0) {
        // Calibration Time: generate offsets and calibrate our MPU6050
        calibrate();
        // turn on the DMP, now that it's ready
        Serial.println(F("Enabling DMP..."));
        mpu.setDMPEnabled(true);

        // enable Arduino interrupt detection
        Serial.print(F("Enabling interrupt detection (Arduino external interrupt "));
        Serial.print(digitalPinToInterrupt(INTERRUPT_PIN));
        Serial.println(F(")..."));
        attachInterrupt(digitalPinToInterrupt(INTERRUPT_PIN), dmpDataReady, RISING);
        mpuIntStatus = mpu.getIntStatus();

        // set our DMP Ready flag so the main loop() function knows it's okay to use it
        Serial.println(F("DMP ready! Waiting for first interrupt..."));
        dmpReady = true;

        // get expected DMP packet size for later comparison
        packetSize = mpu.dmpGetFIFOPacketSize();
    } else {
        // ERROR!
        // 1 = initial memory load failed
        // 2 = DMP configuration updates failed
        // (if it's going to break, usually the code will be 1)
        Serial.print(F("DMP Initialization failed (code "));
        Serial.print(devStatus);
        Serial.println(F(")"));
    }

    // configure LED for output
    pinMode(LED_PIN, OUTPUT);
}

void loop() {
    // axis
    readSerial();

    // if programming failed, don't try to do anything
    if (!dmpReady) return;

    bool currentButtonState = digitalRead(BUTTON_PIN);
    if (currentButtonState != lastButtonState) {
        delay(50);
        lastButtonState = currentButtonState;
        if (currentButtonState != baseButtonState) calibrate();
    }

    int moveAmount = (analogRead(A0)) - 512;

    // read a packet from FIFO
    if (mpu.dmpGetCurrentFIFOPacket(fifoBuffer)) { // Get the Latest packet

        mpu.dmpGetQuaternion(&q, fifoBuffer);
        // Serial.print(q.w, 4);
        // Serial.print(',');
        // Serial.print(q.x, 4);
        // Serial.print(',');
        // Serial.print(q.y, 4);
        // Serial.print(',');
        // Serial.print(q.z, 4);
        // Serial.print(',');
        // Serial.println(moveAmount);

      Serial.print(F("type:alternative__key:gyro__w:"));
      Serial.print(q.w, 4);
      Serial.print(F("__x:"));
      Serial.print(q.x, 4);
      Serial.print(F("__y:"));
      Serial.print(q.y, 4);
      Serial.print(F("__z:"));
      Serial.print(q.z, 4);
      Serial.print(F("__moveAmount:"));
      Serial.println(moveAmount);

      // Serial.println(F("type:alternative__key:gyro__event:calibrated")); // AXIS


        // blink LED to indicate activity
        blinkState = !blinkState;
        digitalWrite(LED_PIN, blinkState);
    }
}
