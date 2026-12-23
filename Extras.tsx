import { CGTool, BatteryTool } from './flight-engineering';
import { Dispatch, SetStateAction, useState } from 'react';
import './extras.css';

export const extraTabs = [
  ['cg', '重心与静稳'],
  ['battery', '动力与续航'],
] as const;

const uid = () =>
  globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

function useSaved<T>(
  key: string,
  initial: T,
  validate: (x: unknown) => x is T
): [T, Dispatch<SetStateAction<T>>, string] {
  const [warning, W] = useState('');
  const [data, D] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key);
      if (s) {
        const x = JSON.parse(s);
        if (validate(x)) return x;
      }
    } catch {}
    return initial;
  });
  const set: Dispatch<SetStateAction<T>> = next =>
    D(old => {
      const value = typeof next === 'function' ? (next as (o: T) => T)(old) : next;
      try {
        localStorage.setItem(key, JSON.stringify(value));
        W('');
      } catch {
        W('本机保存失败，当前更改仅在本次页面保留。');
      }
      return value;
    });
  return [data, set, warning];
}

function CG() {
  return <CGTool useSaved={useSaved} uid={uid} />;
}

function Battery() {
  return <BatteryTool useSaved={useSaved} />;
}

export default function Extras({ tab }: { tab: string }) {
  return (
    <>
      <div hidden={tab !== 'cg'}>
        <CG />
      </div>
      <div hidden={tab !== 'battery'}>
        <Battery />
      </div>
    </>
  );
}
