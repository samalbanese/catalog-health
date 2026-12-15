import { App } from "./App";
import { Replay } from "./ui/Replay";
import styles from "./workspace.css?inline";
export function Workspace({ initialFile, onReturn }: { initialFile?: File; onReturn?: () => void }) {
  return (
    <>
      <style>{styles}</style>
      {new URLSearchParams(location.search).has("replay") ? (
        <Replay />
      ) : (
        <App initialFile={initialFile} onReturn={onReturn} />
      )}
    </>
  );
}
