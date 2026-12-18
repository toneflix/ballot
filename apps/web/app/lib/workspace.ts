import type { Schemas } from '@ballot/api-client';
import { api, expectData } from './api';

/** Shares one workspace request between a layout and its page during a navigation. */
class WorkspaceViews {
  private static readonly SHARE_FOR_MS = 2000;

  private readonly views = new Map<string, { at: number; view: Promise<Schemas['WorkspaceView']> }>();

  load(slug: string): Promise<Schemas['WorkspaceView']> {
    const cached = this.views.get(slug);
    if (cached && Date.now() - cached.at < WorkspaceViews.SHARE_FOR_MS) {
      return cached.view;
    }

    const view = api.GET('/workspaces/{workspace}', { params: { path: { workspace: slug } } }).then(expectData);
    view.catch(() => this.views.delete(slug));
    this.views.set(slug, { at: Date.now(), view });

    return view;
  }

  clear(): void {
    this.views.clear();
  }
}

export const workspaceViews = new WorkspaceViews();
