import React from "react";
import ArrowRight from "../components/ArrowRight";
import CSRepIcon from "../components/CSRepIcon";
import { getCSRepAutoImportUrl } from "./helpers";

export default function CSRepListButton({ id }: { id: string }) {
  function handleClick(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();

    // Match page forwards to FACEIT, which returns here once imported
    open(getCSRepAutoImportUrl(id, location.href), "_blank");
  }

  return (
    <>
      <span className="__csrep-upload-arrow">
        <ArrowRight />
      </span>
      <button className="__csrep-upload-button" onClick={handleClick}>
        <CSRepIcon />
        Upload Match
      </button>
    </>
  );
}
