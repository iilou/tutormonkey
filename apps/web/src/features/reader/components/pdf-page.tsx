import { memo, type ReactNode } from "react";
import { Page } from "react-pdf";

type PdfPageProps = {
  number: number;
  ratio: number;
  width: number;
  scale: number;
  isMounted: boolean;
  onTextLayerRender: () => void;
  failure: ReactNode;
};

export const PdfPage = memo(function PdfPage({
  number,
  ratio,
  width,
  scale,
  isMounted,
  onTextLayerRender,
  failure,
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
          error={failure}
        />
      )}
    </div>
  );
});
