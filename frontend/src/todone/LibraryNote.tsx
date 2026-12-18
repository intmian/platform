import {useContext, useEffect, useRef} from 'react';
import type {CSSProperties} from 'react';
import {Button, Flex, Image, Tooltip} from 'antd';
import {CloseOutlined, PictureOutlined} from '@ant-design/icons';
import {fileToMarkdown} from '../common/fileMarkdown';
import {useImageUpload} from '../common/useImageUpload';
import LibraryVoiceInput, {VoiceContext} from './LibraryVoiceInput';
import {imageUrl, joinNote, readNote, splitNote} from './libraryNoteImages';

const thumbStyle: CSSProperties = {objectFit: 'cover', borderRadius: 6, border: '1px solid var(--pf-border-2)'};

/** 一排缩略图，点开看大图，可以左右翻。 */
export function LibraryNoteImages({urls, size = 56}: { urls: string[], size?: number }) {
    if (!urls.length) return null;
    return <Image.PreviewGroup>
        <Flex wrap gap={6} style={{marginTop: 6}}>
            {urls.map((url, i) => <Image key={`${url}-${i}`} src={url} alt="备注图片" width={size} height={size}
                                         loading="lazy" preview={{mask: false}} style={thumbStyle}/>)}
        </Flex>
    </Image.PreviewGroup>;
}

/** 完整显示一条备注：文字 + 图片。 */
export function LibraryNoteBody({content}: { content: string }) {
    const {text, urls} = readNote(content);
    return <>
        {text || !urls.length
            ? <div style={{whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>{text || '-'}</div>
            : null}
        <LibraryNoteImages urls={urls} size={96}/>
    </>;
}

interface InputProps {
    value: string;
    onChange: (value: string) => void;
    active: boolean;
    disabled?: boolean;
    placeholder?: string;
}

/** 备注输入框：文字、语音，加上选图或直接粘贴图片。图片显示成输入框下面的缩略图，不把地址塞进文字里。 */
export default function LibraryNoteInput(props: InputProps) {
    // 关掉弹窗就整个卸载，没传完的图片不会跑进下一条备注
    return props.active ? <NoteSession {...props}/> : null;
}

function NoteSession({value, onChange, disabled, placeholder}: InputProps) {
    const scope = useContext(VoiceContext);
    const owner = useRef(Symbol('note-image'));
    const mounted = useRef(true);
    // 上传要等一会儿，期间可能又打了字，传完时要接在最新内容后面
    const latest = useRef(value);
    latest.current = value;

    const change = (next: string) => {
        latest.current = next;
        onChange(next);
    };
    const {uploading, selectLocalFile, uploadSingle} = useImageUpload((file) => {
        if (!mounted.current || !file.isImage) return;
        const {text, images} = splitNote(latest.current);
        change(joinNote({text, images: [...images, fileToMarkdown(file)]}));
    });

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    // 上传时占住“忙”的标记：弹窗的确认按钮会跟着禁用，免得图片没传完就保存
    const {setBusy} = scope;
    const setBusyRef = useRef(setBusy);
    setBusyRef.current = setBusy;
    useEffect(() => {
        if (!uploading) return;
        const id = owner.current;
        setBusyRef.current(id, true);
        return () => setBusyRef.current(id, false);
    }, [uploading]);

    const blocked = disabled || scope.busy;
    const onPaste = async (e: React.ClipboardEvent) => {
        const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (!files.length) return;
        e.preventDefault();
        if (blocked) return;
        for (const file of files) await uploadSingle(file);
    };

    const {text, images} = splitNote(value);
    return <div onPaste={(e) => void onPaste(e)}>
        <LibraryVoiceInput
            active
            disabled={disabled}
            label="备注"
            rows={4}
            placeholder={placeholder}
            value={text}
            onChange={(next) => change(joinNote({text: next, images: splitNote(latest.current).images}))}
            extra={<Tooltip title="添加图片">
                <Button size="small" shape="circle" icon={<PictureOutlined/>} aria-label="添加图片"
                        loading={uploading} disabled={blocked && !uploading} onClick={() => selectLocalFile(true)}/>
            </Tooltip>}
        />
        {images.length ? <Image.PreviewGroup>
            <Flex wrap gap={10} style={{marginTop: 10}}>
                {images.map((image, i) => <div key={`${image}-${i}`} style={{position: 'relative', lineHeight: 0}}>
                    <Image src={imageUrl(image)} alt="备注图片" width={72} height={72} preview={{mask: false}} style={thumbStyle}/>
                    <Button size="small" shape="circle" icon={<CloseOutlined/>} aria-label="移除图片" disabled={disabled}
                            style={{position: 'absolute', top: -8, right: -8}}
                            onClick={() => {
                                const now = splitNote(latest.current);
                                change(joinNote({text: now.text, images: now.images.filter((_, j) => j !== i)}));
                            }}/>
                </div>)}
            </Flex>
        </Image.PreviewGroup> : null}
    </div>;
}
