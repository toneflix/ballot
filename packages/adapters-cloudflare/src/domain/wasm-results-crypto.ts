import { type Commitment, CommitmentWire, type ResultsCrypto, type SignedCommitment } from '@ballot/app';
import { domainCore } from './domain-core';

export class WasmResultsCrypto implements ResultsCrypto {
  constructor(private readonly masterSecret: string) {}

  publicKey(electionId: string): string {
    return domainCore().electionPublicKey(this.masterSecret, electionId);
  }

  sign(commitment: Commitment): string {
    return domainCore().signCommitment(this.masterSecret, JSON.stringify(CommitmentWire.toDomain(commitment)));
  }

  verify(signed: SignedCommitment, publicKey: string): boolean {
    return domainCore().verifyCommitment(
      JSON.stringify(CommitmentWire.toDomain(signed.commitment)),
      publicKey,
      signed.signature,
    );
  }

  receiptHash(code: string): string | null {
    try {
      return domainCore().receiptHash(code);
    } catch {
      return null;
    }
  }
}
