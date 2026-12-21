import forge from "node-forge";
import { SignedXml } from "xml-crypto";

export type PfxCredentials = {
  privateKeyPem: string;
  certificatePem: string;
  cnpjFromCert: string | null;
};

export function extractPfxCredentials(
  pfxBase64: string,
  passphrase: string,
): PfxCredentials {
  const derBytes = forge.util.decode64(pfxBase64.trim());
  const asn1 = forge.asn1.fromDer(derBytes);
  const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, passphrase);

  const keyBags =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] ??
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ??
    [];

  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ??
    [];

  const keyBag = keyBags.find((b) => b.key);
  const certBag = certBags.find((b) => b.cert);

  if (!keyBag?.key || !certBag?.cert) {
    throw new Error(
      "Não foi possível extrair chave privada e certificado X.509 do arquivo .pfx/.p12.",
    );
  }

  const privateKeyPem = forge.pki.privateKeyToPem(keyBag.key);
  const certificatePem = forge.pki.certificateToPem(certBag.cert);

  const cnAttr = certBag.cert.subject.getField("CN");
  const cnValue = typeof cnAttr?.value === "string" ? cnAttr.value : "";
  const cnpjMatch = cnValue.match(/(\d{14})/);
  const cnpjFromCert = cnpjMatch ? cnpjMatch[1] : null;

  return { privateKeyPem, certificatePem, cnpjFromCert };
}

export function signInfElement(
  xml: string,
  elementLocalName: "infDPS" | "infPedReg",
  credentials: PfxCredentials,
): string {
  const sig = new SignedXml({
    privateKey: credentials.privateKeyPem,
    publicCert: credentials.certificatePem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm:
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
  });

  sig.addReference({
    xpath: `//*[local-name(.)='${elementLocalName}']`,
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    ],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
  });

  sig.computeSignature(xml, {
    location: {
      reference: `//*[local-name(.)='${elementLocalName}']`,
      action: "after",
    },
  });

  return sig.getSignedXml();
}
