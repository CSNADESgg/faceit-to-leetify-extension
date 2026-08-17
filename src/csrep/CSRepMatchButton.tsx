import React from "react";
import CSRepIcon from "../components/CSRepIcon";
import { getFaceitImportUrl } from "./helpers";

export default function CSRepMatchButton({ faceitUrl }: { faceitUrl: string }) {
  function handleClick(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();

    location.href = getFaceitImportUrl(faceitUrl);
  }

  return (
    <button className="__csrep-import-button" onClick={handleClick}>
      <CSRepIcon />
      Auto-Import Faceit Match
    </button>
  );
}
