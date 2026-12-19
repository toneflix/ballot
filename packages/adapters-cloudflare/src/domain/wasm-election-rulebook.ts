import type { ElectionRulebook, ElectionRules, ElectionStatus } from '@ballot/app';
import { domainCore } from './domain-core';

export class WasmElectionRulebook implements ElectionRulebook {
  rules(status: ElectionStatus): ElectionRules {
    return JSON.parse(domainCore().electionRules(status));
  }
}
