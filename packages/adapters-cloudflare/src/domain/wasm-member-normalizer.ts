import type { MemberInput, MemberNormalizer, MemberRecord } from '@ballot/app';
import { domainCore } from './domain-core';

export class WasmMemberNormalizer implements MemberNormalizer {
  private regions: string[] | null = null;

  normalize(region: string, members: MemberInput[]): MemberRecord[] {
    return JSON.parse(domainCore().normalizeMembers(JSON.stringify({ region, members })));
  }

  phoneRegions(): string[] {
    this.regions ??= JSON.parse(domainCore().phoneRegions()) as string[];

    return this.regions;
  }
}
