// Holds the construction scene's space with its faint far skyline while the scene's chunk loads.
export default function ConstructionPlaceholder() {
  return (
    <div className="construction-scene" aria-hidden="true">
      <svg className="construction-svg" viewBox="0 0 900 180" preserveAspectRatio="xMidYMax meet" focusable="false">
        <path
          className="sky-far-fill"
          d="M28 158V112h62v46H28Zm88 0V74h44V62h28v96h-72Zm96 0V92h54v66h-54Zm144 0V86h58v72h-58Zm244 0V96h54v62h-54Zm140 0V82h58v76h-58Zm70 0V104h62v54h-62Z"
        />
      </svg>
      <p className="construction-touch-hint">&nbsp;</p>
    </div>
  );
}
