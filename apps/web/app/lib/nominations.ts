import type { Schemas } from '@ballot/api-client';

type Stage = Schemas['NominationStage'];

/** Words for a nomination's stage, as voters and organizers see it. */
export function stageLabel(stage: Stage): string {
  switch (stage.stage) {
    case 'awaiting_seconders':
      return stage.missing === 1
        ? 'Needs 1 more person to back it'
        : `Needs ${stage.missing ?? 0} more people to back it`;
    case 'awaiting_nominee':
      return 'Waiting for them to say yes';
    case 'ready_for_review':
      return 'Ready for review';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'withdrawn':
      return 'They said no';
  }
}
