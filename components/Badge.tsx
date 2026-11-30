import { cn } from "@/lib/utils";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  variant?: 'success' | 'warning' | 'danger' | 'info';
}

export default function Badge({ children, variant = 'info', className, ...props }: BadgeProps) {
  const variants = {
    success: 'bg-green-50 text-green-600 border-green-100',
    warning: 'bg-yellow-50 text-yellow-600 border-yellow-100',
    danger: 'bg-red-50 text-red-600 border-red-100',
    info: 'bg-mainetti-50 text-mainetti-800 border-mainetti-200',
  };

  return (
    <span 
      className={cn(
        "px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
        variants[variant],
        className
      )} 
      {...props}
    >
      {children}
    </span>
  );
}
