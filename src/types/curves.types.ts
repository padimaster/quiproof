export interface StandardCurve {
  name: string;
  p: string;
  a: string;
  b: string;
  G: string;
  n: string;
  h: string;
}

export enum CURVE_NAME {
  SECP192R1 = "secp192r1",
  SECP224R1 = "secp224r1",
  SECP256K1 = "secp256k1",
  SECP256R1 = "secp256r1",
  SECP384R1 = "secp384r1",
  SECP521R1 = "secp521r1",
  BRAINPOOLP192R1 = "brainpoolP192r1",
  BRAINPOOLP224R1 = "brainpoolP224r1",
  BRAINPOOLP256R1 = "brainpoolP256r1",
  BRAINPOOLP384R1 = "brainpoolP384r1",
  BRAINPOOLP512R1 = "brainpoolP512r1",
}

export enum CURVE_BITS {
  SECP192R1 = 192,
  SECP224R1 = 224,
  SECP256R1 = 256,
  SECP384R1 = 384,
  SECP521R1 = 521,
  BRAINPOOLP192R1 = 192,
  BRAINPOOLP224R1 = 224,
  BRAINPOOLP256R1 = 256,
  BRAINPOOLP384R1 = 384,
  BRAINPOOLP512R1 = 512,
}
