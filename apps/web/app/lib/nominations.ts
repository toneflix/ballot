import type { Schemas } from '@ballot/api-client';

type Stage = Schemas['NominationStage'];

/** Words for a nomination's stage, as voters and organizers see it. */
export function stageLabel(stage: Stage): string {
  switch (stage.stage) {
    case 'awaiting_seconders':
      return stage.missing === 1 ? 'Waiting for 1 seconder' : `Waiting for ${stage.missing ?? 0} seconders`;
    case 'awaiting_nominee':
      return 'Waiting for nominee to accept';
    case 'ready_for_review':
      return 'Ready for review';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'withdrawn':
      return 'Declined by nominee';
  }
}
