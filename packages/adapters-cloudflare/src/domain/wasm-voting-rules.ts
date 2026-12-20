import type {
  AccreditationRules,
  BallotChoice,
  BallotRules,
  BallotSheet,
  CodeRoute,
  CodeRules,
  NominationRules,
  NominationSettings,
  NominationStage,
  NominationStatus,
} from '@ballot/app';

import { domainCore } from './domain-core';

type Rules = Pick<NominationSettings, 'who' | 'secondersRequired' | 'perPersonPerOffice' | 'allowSelf'>;
type Facts = { status: NominationStatus; seconds: number; accepted: boolean };

const toCrateRules = (rules: Rules) => ({
  who: rules.who,
  seconders_required: rules.secondersRequired,
  per_person_per_office: rules.perPersonPerOffice,
  allow_self: rules.allowSelf,
});

/** Accreditation rules from the Rust domain core. */
export class WasmAccreditationRules implements AccreditationRules {
  route(policy: { methods: string[]; fallback: boolean }, held: { email: boolean; phone: boolean }) {
    return JSON.parse(
      domainCore().accreditationRoute(
        JSON.stringify({ policy: { methods: policy.methods, fallback: policy.fallback }, held }),
      ),
    ) as { ok: CodeRoute } | { error: string };
  }

  codeRules(): CodeRules {
    return JSON.parse(domainCore().codeRules());
  }
}

/** Toneflix Ballot rules from the Rust domain core. */
export class WasmBallotRules implements BallotRules {
  validate(sheet: BallotSheet, choices: BallotChoice[]) {
    const definition = {
      offices: sheet.offices.map((office) => ({
        id: office.id,
        allow_abstain: office.allow_abstain,
        candidate_ids: office.candidates.map((candidate) => candidate.id),
      })),
    };

    return JSON.parse(domainCore().validateBallot(JSON.stringify({ definition, choices })));
  }
}

/** Nomination rules from the Rust domain core. */
export class WasmNominationRules implements NominationRules {
  validate(rules: Rules) {
    return JSON.parse(domainCore().validateNominationRules(JSON.stringify(toCrateRules(rules))));
  }

  checkNew(rules: Rules, nominatorIsNominee: boolean, madeForOffice: number) {
    return JSON.parse(
      domainCore().nominationCheckNew(
        JSON.stringify({
          rules: toCrateRules(rules),
          nominator_is_nominee: nominatorIsNominee,
          made_for_office: madeForOffice,
        }),
      ),
    );
  }

  checkSecond(
    rules: Rules,
    facts: Facts,
    attempt: { isNominator: boolean; isNominee: boolean; alreadySeconded: boolean },
  ) {
    return JSON.parse(
      domainCore().nominationCheckSecond(
        JSON.stringify({
          rules: toCrateRules(rules),
          facts,
          attempt: {
            is_nominator: attempt.isNominator,
            is_nominee: attempt.isNominee,
            already_seconded: attempt.alreadySeconded,
          },
        }),
      ),
    );
  }

  checkDecision(rules: Rules, facts: Facts, approve: boolean) {
    return JSON.parse(
      domainCore().nominationCheckDecision(JSON.stringify({ rules: toCrateRules(rules), facts, approve })),
    );
  }

  stage(rules: Rules, facts: Facts): NominationStage {
    return JSON.parse(domainCore().nominationStage(JSON.stringify({ rules: toCrateRules(rules), facts })));
  }
}
