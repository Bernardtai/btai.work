type ShowcaseSkeletonProps = {
  className?: string;
  /** When true, uses a shorter pulse instead of shimmer. */
  static?: boolean;
};

export function ShowcaseSkeleton({ className = '', static: isStatic = false }: ShowcaseSkeletonProps) {
  return (
    <div
      className={`ref-skeleton${isStatic ? ' ref-skeleton-static' : ''}${className ? ` ${className}` : ''}`}
      aria-hidden
    />
  );
}
