import { forwardRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { Field } from './Field';
import { type } from './theme';

interface Props {
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    onSubmit?: () => void;
    error?: string | null;
    help?: string;
    autoFocus?: boolean;
    editable?: boolean;
}

// Digits only, hidden, never offered to autofill or the keyboard's memory.
export const PinField = forwardRef<TextInputInstance, Props>(function PinField({ onChangeText, onSubmit, ...rest }, ref) {
    return (
        <Field
            ref={ref}
            {...rest}
            onChangeText={(v) => onChangeText(v.replace(/\D/g, '').slice(0, 6))}
            onSubmitEditing={onSubmit}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            autoComplete="off"
            autoCorrect={false}
            importantForAutofill="no"
            contextMenuHidden
            returnKeyType="done"
            maxFontSizeMultiplier={1.6}
            inputStyle={{ letterSpacing: 8, fontSize: type.titleLarge.fontSize }}
        />
    );
});
