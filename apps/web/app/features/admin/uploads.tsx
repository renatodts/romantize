import { createContext, type ReactNode, useCallback, useContext, useState } from "react";

type Track = <T>(upload: Promise<T>) => Promise<T>;

const Uploads = createContext<Track>((upload) => upload);

/** Counts the uploads of a form. It cannot be saved meanwhile, or a photo that arrives later is lost. */
export function useUploads() {
  const [count, setCount] = useState(0);
  const track = useCallback<Track>(async (upload) => {
    setCount((current) => current + 1);
    try {
      return await upload;
    } finally {
      setCount((current) => current - 1);
    }
  }, []);
  return { uploading: count > 0, track };
}

export function UploadsOf({ track, children }: { track: Track; children: ReactNode }) {
  return <Uploads value={track}>{children}</Uploads>;
}

/** For a field that uploads: tells the form around it. */
export const useTrackUpload = () => useContext(Uploads);
