export async function scanAndroid(opts: NFCScanOpts): Promise<NFCScanResult> {
    const { SelfPassportReader: PassportReader } = NativeModules;
    if (!PassportReader) {
      throw new Error('PassportReader not found, check if its linked correctly');
    }
  
    try {
      PassportReader.reset();
      const { passportNumber, dateOfBirth, dateOfExpiry, canNumber, useCan } = opts;
  
      if (!passportNumber || !dateOfBirth || !dateOfExpiry) {
        throw new Error('NFC scanning requires passportNumber, dateOfBirth, and dateOfExpiry');
      }
  
      const scanOptions = {
        documentNumber: passportNumber,
        dateOfBirth: dateOfBirth,
        dateOfExpiry: dateOfExpiry,
        canNumber: canNumber || '',
        useCan: useCan || false,
      };
  
      const result = await PassportReader.scan(scanOptions);
  
      const dgHashesObj = JSON.parse(result.dataGroupHashes);
      const dg1HashString = dgHashesObj['1'];
      const dg1Hash = Array.from(Buffer.from(dg1HashString, 'hex'));
      const dg2Hash = dgHashesObj['2'];
      const pem = '-----BEGIN CERTIFICATE-----' + result.documentSigningCertificate + '-----END CERTIFICATE-----';
  
      const dgPresents = Object.keys(dgHashesObj)
        .map(key => parseInt(key, 10))
        .filter(num => !isNaN(num))
        .sort((a, b) => a - b);
  
      const mrz_clean = result.mrz.replace(/\n/g, '');
      const document_type = mrz_clean.length === 88 ? 'passport' : 'id_card';
  
      return {
        passportData: {
          mrz: mrz_clean,
          dsc: pem,
          dg2Hash: dg2Hash,
          dg1Hash: dg1Hash,
          dgPresents: dgPresents,
          eContent: JSON.parse(result.encapContent),
          signedAttr: JSON.parse(result.eContent),
          encryptedDigest: JSON.parse(result.encryptedDigest),
          documentType: document_type,
          documentCategory: document_type,
          parsed: false,
          mock: false,
        } as PassportData,
      };
    } catch (error) {
      throw new Error(`NFC scanning failed: ${error}`);
    }
  }