import React from 'react';
import {
  Layers, AlertTriangle, Clock, Truck, Scale, Flame,
  CheckCircle2, RotateCcw, Bookmark, Sparkles, Package,
  FileText, Tag, Filter, ShieldCheck
} from 'lucide-react';

export const SliceIcon: React.FC<{ iconName?: string; className?: string }> = ({
  iconName,
  className = 'w-3.5 h-3.5'
}) => {
  switch (iconName) {
    case 'AlertTriangle':
      return <AlertTriangle className={className} />;
    case 'Clock':
      return <Clock className={className} />;
    case 'Truck':
      return <Truck className={className} />;
    case 'Scale':
      return <Scale className={className} />;
    case 'Flame':
      return <Flame className={className} />;
    case 'CheckCircle2':
      return <CheckCircle2 className={className} />;
    case 'RotateCcw':
      return <RotateCcw className={className} />;
    case 'Bookmark':
      return <Bookmark className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    case 'Package':
      return <Package className={className} />;
    case 'FileText':
      return <FileText className={className} />;
    case 'Tag':
      return <Tag className={className} />;
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    case 'Filter':
      return <Filter className={className} />;
    case 'Layers':
    default:
      return <Layers className={className} />;
  }
};
