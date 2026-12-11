import React from 'react';
import styled from 'styled-components';

interface Props {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** Required: the switch has no visible label of its own. */
    label: string;
    disabled?: boolean;
}

const trackColor = (checked: boolean) => (checked ? 'var(--pl-switch-on)' : 'var(--pl-switch-off)');

const Track = styled.button<{ $checked: boolean; $disabled: boolean }>`
    position: relative;
    flex: 0 0 auto;
    width: 38px;
    height: 22px;
    padding: 0;
    border: 1px solid ${({ $checked }) => trackColor($checked)};
    border-radius: 11px;
    background-color: ${({ $checked }) => trackColor($checked)};
    cursor: ${({ $disabled }) => ($disabled ? 'not-allowed' : 'pointer')};
    opacity: ${({ $disabled }) => ($disabled ? 0.45 : 1)};
    transition:
        background-color 0.16s,
        border-color 0.16s;
    -webkit-app-region: no-drag;

    &::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background-color: #fff;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
        transform: translateX(${({ $checked }) => ($checked ? '16px' : '0')});
        transition: transform 0.16s ease;
    }

    &:focus-visible {
        outline: 2px solid var(--pl-primary);
        outline-offset: 2px;
    }
`;

/**
 * The settings page's switch, styled after the macOS one: a 38x22 track with a
 * 16px white knob inset 3px from the edge (1px border + 2px), which keeps the
 * knob's travel symmetric at 16px.
 *
 * The track uses the platform switch greys (`--pl-switch-on` /
 * `--pl-switch-off`) rather than the theme's accent: the green accent is the
 * progress ring's colour, and next to the settings page's blue focus rings and
 * neutral segmented controls it read as a third brand colour. The knob's
 * position is the primary signal; the fill only has to differ from the other
 * state, which it does in both themes.
 *
 * A real `<button role="switch">` rather than antd's `Switch`: the switch only
 * appears on this page, and owning the DOM keeps the track height, knob travel
 * and focus ring under our own control instead of a specificity fight with
 * antd's generated styles. Enter and Space already toggle a button, so nothing
 * has to forward keys here.
 */
const SettingSwitch: React.FunctionComponent<Props> = ({ checked, onChange, label, disabled }) => (
    <Track
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        $checked={checked}
        $disabled={!!disabled}
        onClick={() => onChange(!checked)}
    />
);

export default SettingSwitch;
