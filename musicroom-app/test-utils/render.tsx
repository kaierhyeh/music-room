// Minimal screen helpers on top of `test-renderer`, for the scenario tests.
import React, { act } from 'react';
import { createRoot } from 'test-renderer';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Lets pending promises and the timers due within `ms` run (needs fake timers).
export async function elapse(ms = 50) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

export async function render(element: React.ReactElement) {
  const root = createRoot();
  await act(async () => {
    root.render(element);
  });
  await elapse();

  const textOf = (node: any): string =>
    typeof node === 'string' ? node : node.children.map(textOf).join('');

  return {
    // Everything the user can read, one element per line.
    text: () =>
      root.container
        .queryAll((n) => n.type === 'Text', { includeSelf: false })
        .map(textOf)
        .join('\n'),

    // Presses the control that holds the text `label`.
    async press(label: string) {
      const [target] = root.container.queryAll((n) => n.type === 'Text' && textOf(n).includes(label));
      if (!target) throw new Error(`nothing on screen reads "${label}"`);
      let fiber: any = target.unstable_fiber;
      while (fiber && typeof fiber.memoizedProps?.onPress !== 'function') fiber = fiber.return;
      if (!fiber) throw new Error(`"${label}" cannot be pressed`);
      await act(async () => {
        fiber.memoizedProps.onPress();
      });
      await elapse();
    },

    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}
