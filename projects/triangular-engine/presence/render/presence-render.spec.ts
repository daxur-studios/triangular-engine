import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { PerspectiveCamera, Vector3 } from 'three';
import { EngineService, OrbitControlsComponent } from 'triangular-engine';
import type { IPresenceView } from 'triangular-engine/presence';
import { behindGlobe, cursorLook } from './cursor-look';
import { type ICursorView, PresenceCursorsComponent } from './presence-cursors.component';
import { PresenceFollowDirective } from './presence-follow.directive';

describe('cursorLook', () => {
  it('grows a little near, and becomes a fading dot far away', () => {
    expect(cursorLook(20).scale).toBeGreaterThan(1.2);
    expect(cursorLook(400)).toEqual({ mode: 'pointer', scale: 1, opacity: 1 });
    expect(cursorLook(1000).mode).toBe('dot');
    expect(cursorLook(5000).opacity).toBeCloseTo(0.45, 6);
    expect(cursorLook(20, { near: 1, dot: 10, faint: 30 }).mode).toBe('dot');
  });
});

describe('behindGlobe', () => {
  const globe = { center: [0, 0, 0] as [number, number, number], radius: 100 };
  const eye = new Vector3(0, 0, 300);

  it('hides only the far side', () => {
    expect(behindGlobe(eye, new Vector3(0, 0, 100), globe)).toBe(false);
    expect(behindGlobe(eye, new Vector3(60, 0, 80), globe)).toBe(false);
    expect(behindGlobe(eye, new Vector3(0, 0, -100), globe)).toBe(true);
    expect(behindGlobe(eye, new Vector3(0, 0, -500), globe)).toBe(true);
    expect(behindGlobe(eye, new Vector3(200, 0, -100), globe)).toBe(false);
  });
});

function fakeEngine() {
  const camera = new PerspectiveCamera(60, 1, 0.1, 5000);
  camera.position.set(0, 0, 300);
  camera.updateProjectionMatrix();
  return {
    camera,
    tick$: new BehaviorSubject(0.05),
    postTick$: new Subject<number>(),
    beforeRender$: new Subject<number>(),
    mousedown$: new BehaviorSubject<MouseEvent | null>(null),
    mouseup$: new BehaviorSubject<MouseEvent | null>(null),
    mousemove$: new BehaviorSubject<MouseEvent | null>(null),
    wheel$: new BehaviorSubject<WheelEvent | null>(null),
  };
}

describe('presenceCursors', () => {
  it('shows someone behind the planet as a dot, and hides someone with no place', () => {
    const engine = fakeEngine();
    TestBed.configureTestingModule({ providers: [{ provide: EngineService, useValue: engine }] });
    const fixture = TestBed.createComponent(PresenceCursorsComponent);
    const host: HTMLElement = fixture.nativeElement;
    Object.assign(host.style, { position: 'fixed', width: '600px', height: '600px' });
    const person = (id: string, scenePosition: ICursorView['scenePosition']): ICursorView =>
      ({ participant: { id, name: id, color: 'red', kind: 'coded' }, scenePosition, say: null });
    fixture.componentRef.setInput('cursors', [person('front', [0, 0, 100]), person('back', [0, 0, -100]), person('away', null), person('side', [900, 0, 0])]);
    fixture.componentRef.setInput('globe', { center: [0, 0, 0], radius: 100 });
    fixture.detectChanges();
    engine.beforeRender$.next(0);
    const buttons = Array.from(host.querySelectorAll('button'));
    expect(buttons.map(b => b.hidden)).toEqual([false, false, true, false]);
    expect(buttons.map(b => b.dataset['mode'])).toEqual(['pointer', 'dot', undefined, 'edge']);
    let followed = '';
    fixture.componentInstance.follow.subscribe(id => (followed = id));
    buttons[1]!.click();
    expect(followed).toBe('back');
  });
});

@Component({ changeDetection: ChangeDetectionStrategy.Eager, selector: 'orbitControls', template: '', providers: [{ provide: OrbitControlsComponent, useExisting: FakeOrbitComponent }] })
class FakeOrbitComponent {
  readonly object = new PerspectiveCamera();
  readonly orbitControls = signal({
    object: this.object,
    target: new Vector3(),
    setUpVector: (up: Vector3) => this.object.up.copy(up),
  });
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FakeOrbitComponent, PresenceFollowDirective],
  template: `<orbitControls [presenceFollow]="view()" [presenceFollowAround]="[0, 0, 0]" (presenceFollowEnd)="ended = ended + 1; view.set(null)" />`,
})
class HostComponent {
  readonly view = signal<IPresenceView | null>(null);
  readonly orbit = viewChild.required(FakeOrbitComponent);
  ended = 0;
}

describe('presenceFollow', () => {
  const setUp = () => {
    const engine = fakeEngine();
    TestBed.configureTestingModule({ providers: [{ provide: EngineService, useValue: engine }] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    host.orbit().object.position.set(0, 0, 300);
    return { engine, fixture, host, camera: host.orbit().object };
  };

  it('flies around a planet to someone on the far side, and ends up level with them', () => {
    const { engine, fixture, host, camera } = setUp();
    host.view.set({ position: [0, 0, -200], target: [0, 0, -100], up: [0, -1, 0] });
    fixture.detectChanges();
    for (let i = 0; i < 200; i++) {
      engine.postTick$.next(0);
      expect(camera.position.length()).toBeGreaterThan(199);
    }
    expect(camera.position.distanceTo(new Vector3(0, 0, -200))).toBeLessThan(0.5);
    expect(camera.up.y).toBeCloseTo(-1, 4);
  });

  it('lets go on a drag or a zoom, but not on a click', () => {
    const { engine, fixture, host } = setUp();
    const follow = () => {
      host.view.set({ position: [0, 0, 200], target: [0, 0, 100] });
      fixture.detectChanges();
    };
    follow();
    engine.mousedown$.next(new MouseEvent('mousedown', { clientX: 10, clientY: 10 }));
    engine.mousemove$.next(new MouseEvent('mousemove', { clientX: 12, clientY: 11 }));
    engine.mouseup$.next(new MouseEvent('mouseup'));
    engine.mousemove$.next(new MouseEvent('mousemove', { clientX: 90, clientY: 90 }));
    expect(host.ended).toBe(0);
    engine.mousedown$.next(new MouseEvent('mousedown', { clientX: 10, clientY: 10 }));
    engine.mousemove$.next(new MouseEvent('mousemove', { clientX: 40, clientY: 10 }));
    expect(host.ended).toBe(1);
    engine.mouseup$.next(new MouseEvent('mouseup'));
    fixture.detectChanges();
    follow();
    engine.wheel$.next(new WheelEvent('wheel'));
    expect(host.ended).toBe(2);
  });
});
