import { memo } from "react";
import { Page } from "react-pdf";

import { LoadError } from "@/components/ui/load-error";

type PdfPageProps = {
  number: number;
  ratio: number;
  width: number;
  scale: number;
  isMounted: boolean;
  onTextLayerRender: () => void;
  onRetry: () => void;
};

export const PdfPage = memo(function PdfPage({
  number,
  ratio,
  width,
  scale,
  isMounted,
  onTextLayerRender,
  onRetry,
}: PdfPageProps) {
  const pageWidth = width * scale;

  return (
    <div data-page={number} className="bg-document" style={{ width: pageWidth, height: pageWidth * ratio }}>
      {isMounted && (
        <Page
          pageNumber={number}
          width={width}
          scale={scale}
          className="document-page bg-document"
          devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
          renderAnnotationLayer={false}
          onRenderTextLayerSuccess={onTextLayerRender}
          loading={null}
          error={<LoadError message={`Couldn’t show page ${number}.`} onRetry={onRetry} className="light m-5" />}
        />
      )}
    </div>
  );
});
