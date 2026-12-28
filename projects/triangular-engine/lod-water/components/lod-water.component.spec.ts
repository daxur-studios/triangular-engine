import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { PerspectiveCamera, Scene } from 'three';
import { EngineService, PLANET_CONTEXT } from 'triangular-engine';
import { LodWaterComponent } from './lod-water.component';

describe('LodWaterComponent', () => {
  function setup(renderer: object, providers: object[] = []) {
    const engine = {
      scene: new Scene(),
      camera: new PerspectiveCamera(),
      renderer,
      beforeRender$: new Subject<void>(),
      elapsedTime$: new BehaviorSubject(4),
    };
    TestBed.configureTestingModule({
      imports: [LodWaterComponent],
      providers: [{ provide: EngineService, useValue: engine }, ...providers],
    });
    const fixture = TestBed.createComponent(LodWaterComponent);
    const frame = () => {
      fixture.detectChanges();
      engine.beforeRender$.next();
      return fixture.componentInstance.water()!;
    };
    return { engine, fixture, frame };
  }

  it('adds water, follows its inputs each frame and cleans up', () => {
    const { engine, fixture, frame } = setup({ isWebGPURenderer: true });
    const water = frame();
    expect(engine.scene.children).toContain(water.object);
    expect(water.shape.kind).toBe('plane');
    expect(water.time).toBe(4);

    fixture.componentRef.setInput('sea', 3);
    fixture.componentRef.setInput('time', 9);
    fixture.componentRef.setInput('sunDirection', [0, 1, 0]);
    expect(frame()).toBe(water);
    expect(water.waveHeightM).toBe(3);
    expect(water.time).toBe(9);
    expect(water.sunDirection.y).toBe(1);

    fixture.destroy();
    expect(engine.scene.children.length).toBe(0);
  });

  it('rebuilds for a new shape, but not for an equal one', () => {
    const { engine, fixture, frame } = setup({ isWebGPURenderer: true });
    fixture.componentRef.setInput('shape', { kind: 'cylinder', radiusM: 500 });
    const first = frame();
    fixture.componentRef.setInput('shape', { kind: 'cylinder', radiusM: 500 });
    expect(frame()).toBe(first);
    fixture.componentRef.setInput('shape', { kind: 'sphere', radiusM: 500 });
    const second = frame();
    expect(second).not.toBe(first);
    expect(engine.scene.children).toEqual([second.object]);
  });

  it('takes its size and sun from an enclosing planet', () => {
    const planet = { radius: signal(64_000), sunDirection: signal([0, 0, 1]) };
    const { frame } = setup({ isWebGPURenderer: true }, [{ provide: PLANET_CONTEXT, useValue: planet }]);
    const water = frame();
    expect(water.shape).toEqual({ kind: 'sphere', radiusM: 64_000 });
    expect(water.sunDirection.z).toBe(1);
  });

  it('draws nothing on the classic renderer and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { engine, frame } = setup({ isWebGLRenderer: true });
    frame();
    expect(frame()).toBeUndefined();
    expect(engine.scene.children.length).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
