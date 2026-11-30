import { describe, expect, it } from 'vitest';
import { PanelGroupBase, type PanelGroupMember } from '@/ui/panel_group/panel_group_base.js';

/** Panel stub that records what the group did to it. */
class FakePanel implements PanelGroupMember {
  readonly host: HTMLElement;
  readonly calls: string[] = [];
  disposeCount = 0;

  /**
   * Creates the stub.
   *
   * @param host Host element.
   */
  constructor(host: HTMLElement) {
    this.host = host;
  }

  /** Counts disposals. */
  dispose(): void {
    this.disposeCount++;
  }
}

/** Group of fake panels with one setting and one broadcast. */
class FakeGroup extends PanelGroupBase<FakePanel> {
  readonly opened: FakePanel[] = [];

  /**
   * Stores a named setting.
   *
   * @param name Setting name.
   * @param value Setting value.
   */
  settingSet(name: string, value: string): void {
    this.settingApply(name, (panel) => panel.calls.push(`${name}=${value}`));
  }

  /** Sends a refresh to every panel. */
  refresh(): void {
    this.panelsEach((panel) => panel.calls.push('refresh'));
  }

  /**
   * Returns the first panel.
   *
   * @returns First panel or null.
   */
  first(): FakePanel | null {
    return this.panelFirst();
  }

  /**
   * Builds a panel.
   *
   * @param host Host element.
   * @returns New panel.
   */
  protected panelConstruct(host: HTMLElement): FakePanel {
    return new FakePanel(host);
  }

  /**
   * Records the opening, after settings were replayed.
   *
   * @param panel New panel.
   */
  protected panelOpened(panel: FakePanel): void {
    panel.calls.push('opened');
    this.opened.push(panel);
  }
}

describe('PanelGroupBase', () => {
  it('starts empty and does nothing on broadcasts', () => {
    const group = new FakeGroup();
    expect(group.getPanels()).toHaveLength(0);
    expect(group.first()).toBeNull();
    expect(() => group.refresh()).not.toThrow();
  });

  it('replays settings made before a panel opened, then reports it opened', () => {
    const group = new FakeGroup();
    group.settingSet('a', '1');
    group.settingSet('b', '2');
    const panel = group.panelCreate(document.createElement('div'));
    expect(panel.calls).toEqual(['a=1', 'b=2', 'opened']);
  });

  it('replays only the latest value of a setting', () => {
    const group = new FakeGroup();
    group.settingSet('a', '1');
    group.settingSet('a', '2');
    expect(group.panelCreate(document.createElement('div')).calls).toEqual(['a=2', 'opened']);
  });

  it('applies new settings and broadcasts to every open panel', () => {
    const group = new FakeGroup();
    const first = group.panelCreate(document.createElement('div'));
    const second = group.panelCreate(document.createElement('div'));
    group.settingSet('a', '3');
    group.refresh();
    expect(first.calls).toEqual(['opened', 'a=3', 'refresh']);
    expect(second.calls).toEqual(['opened', 'a=3', 'refresh']);
    expect(group.first()).toBe(first);
  });

  it('builds each panel into its own host', () => {
    const group = new FakeGroup();
    const hostA = document.createElement('div');
    const hostB = document.createElement('div');
    group.panelMount(hostA);
    group.panelMount(hostB);
    expect(group.getPanels().map((panel) => panel.host)).toEqual([hostA, hostB]);
  });

  it('releases a mounted panel once, even when the release runs twice', () => {
    const group = new FakeGroup();
    const release = group.panelMount(document.createElement('div'));
    const panel = group.getPanels()[0]!;
    release();
    release();
    expect(panel.disposeCount).toBe(1);
    expect(group.getPanels()).toHaveLength(0);
  });

  it('stops sending to released panels and keeps the others', () => {
    const group = new FakeGroup();
    const first = group.panelCreate(document.createElement('div'));
    const second = group.panelCreate(document.createElement('div'));
    group.panelRelease(first);
    group.refresh();
    expect(first.calls).toEqual(['opened']);
    expect(second.calls).toEqual(['opened', 'refresh']);
    expect(group.first()).toBe(second);
  });

  it('ignores releasing a panel it does not own', () => {
    const group = new FakeGroup();
    const stranger = new FakePanel(document.createElement('div'));
    group.panelRelease(stranger);
    expect(stranger.disposeCount).toBe(0);
  });

  it('disposes every panel and keeps settings for panels opened later', () => {
    const group = new FakeGroup();
    group.settingSet('a', '1');
    const panels = [0, 1, 2].map(() => group.panelCreate(document.createElement('div')));
    group.dispose();
    panels.forEach((panel) => expect(panel.disposeCount).toBe(1));
    expect(group.getPanels()).toHaveLength(0);
    expect(group.panelCreate(document.createElement('div')).calls).toEqual(['a=1', 'opened']);
  });

  it('sends later settings only to panels still open', () => {
    const group = new FakeGroup();
    const first = group.panelCreate(document.createElement('div'));
    const second = group.panelCreate(document.createElement('div'));
    group.settingSet('x', '1');
    group.panelRelease(first);
    group.settingSet('y', '2');
    expect(first.calls).toEqual(['opened', 'x=1']);
    expect(second.calls).toEqual(['opened', 'x=1', 'y=2']);
  });
});
